'use strict';

const { createRemoteJWKSet, jwtVerify } = require('jose');

const LOGIN_PATH = '/auth/cloudflare-access';
// These SPA routes navigate to /welcome client-side, without requesting the sign-in page.
const WORKSPACE_PATH =
  /^\/(?:objects?|page|settings|developers|workflows?|agents?|home|chat|inbox|getting-started)(?:\/|$)/;
// Failed exchanges and second-factor challenges both navigate to /welcome
// in memory. Offer a retry without redirecting away from a pending challenge.
const SESSION_RECOVERY = `<script>
document.addEventListener('DOMContentLoaded', () => {
  const retry = document.createElement('a');
  retry.href = '${LOGIN_PATH}';
  retry.textContent = 'Sign in with Cloudflare Access';
  retry.style.cssText = 'position:fixed;top:12px;right:12px;z-index:1000;padding:8px 12px;border-radius:8px;background:#171717;color:white;font:14px system-ui;text-decoration:none';
  const update = () => {
    retry.hidden = location.pathname !== '/welcome';
  };
  update();
  document.body.append(retry);
  if (window.navigation) {
    window.navigation.addEventListener('currententrychange', update);
  } else {
    new MutationObserver(update).observe(document.body, { childList: true, subtree: true });
  }
});
</script>`;
const LOGIN_PAGE = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in to Twenty</title>
<style>
body{margin:0;min-height:100dvh;display:grid;place-items:center;font:16px system-ui;color:#242424;background:#fafafa}
form{text-align:center;padding:24px}h1{font-size:24px;font-weight:600;margin:0 0 24px}
button{font:inherit;font-weight:500;border:0;border-radius:8px;padding:12px 24px;color:white;background:#171717;cursor:pointer}
button:hover{background:#333}button:focus-visible{outline:3px solid #537fe7;outline-offset:4px}
</style>
<form method="post" action="${LOGIN_PATH}">
<h1>Sign in to Twenty</h1>
<button>Continue with Cloudflare Access</button>
</form></html>`;

function configuration(environment) {
  const issuer = environment.ACCESS_TEAM_DOMAIN;
  const audience = environment.ACCESS_AUDIENCE;
  const origin = environment.SERVER_URL;
  const owner = environment.ACCESS_OWNER_EMAIL?.trim().toLowerCase();
  const allowed = new Set(
    environment.ACCESS_ALLOWED_EMAILS?.split(',').map((email) =>
      email.trim().toLowerCase(),
    ),
  );

  if (
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
    !/^[a-f0-9]{64}$/.test(audience) ||
    !origin?.startsWith('https://') ||
    new URL(origin).origin !== origin ||
    !owner ||
    !allowed.has(owner) ||
    allowed.has('')
  ) {
    throw new Error('Invalid Cloudflare Access configuration');
  }

  return {
    issuer,
    audience,
    origin,
    owner,
    allowed,
    keys: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)),
  };
}

async function verifiedEmail(assertion, config) {
  const { payload } = await jwtVerify(assertion, config.keys, {
    issuer: config.issuer,
    audience: config.audience,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'iat', 'sub', 'email'],
  });
  const email =
    typeof payload.email === 'string' && payload.email.trim().toLowerCase();

  if (payload.type !== 'app' || !payload.sub || !config.allowed.has(email)) {
    throw new Error('Access denied');
  }

  return email;
}

async function signIn(email, owner, services) {
  const { users, memberships, workspaces, auth, signups, exchanges, logins } =
    services;
  const [workspace, extraWorkspace] = await workspaces.find({ take: 2 });
  const user = await users.findUserByEmail(email);

  if (extraWorkspace || user?.disabled) return;

  if (!workspace) {
    if (email !== owner) return;

    const account =
      user ??
      (await signups.signUpWithoutWorkspace(
        { email, isEmailAlreadyVerified: true },
        { provider: 'sso' },
      ));
    const { token } = await exchanges.generateSsoExchangeToken({
      userId: account.id,
      authProvider: 'sso',
    });

    return (
      '/welcome?access=setup#ssoExchangeToken=' + encodeURIComponent(token)
    );
  }

  const member =
    user && (await memberships.checkUserWorkspaceExists(user.id, workspace.id));

  if (!member) {
    const invitation = await auth.findInvitationForSignInUp({
      currentWorkspace: workspace,
      email,
    });

    if (
      !invitation ||
      invitation.revokedAt ||
      user?.canImpersonate ||
      user?.canAccessFullAdminPanel ||
      (user?.passwordHash && !user.isEmailVerified)
    ) {
      return;
    }

    const { userData } = auth.formatUserDataPayload(
      { email, isEmailAlreadyVerified: true },
      user,
    );

    await auth.signInUp({
      userData,
      workspace,
      invitation,
      authParams: { provider: 'sso' },
    });
  }

  const { token } = await logins.generateLoginToken(email, workspace.id, 'sso');

  return '/verify?loginToken=' + encodeURIComponent(token);
}

function registerRoutes(app, config, services) {
  app.get(
    [LOGIN_PATH, '/', '/welcome', /^\/invite\/[^/]+$/, WORKSPACE_PATH],
    async (request, response, next) => {
      if (request.path === '/welcome' && request.query.access === 'setup') {
        return next();
      }

      const sessionToken =
        services.cookies.extractSessionTokenFromRequest(request);

      if (
        request.path !== LOGIN_PATH &&
        sessionToken &&
        (await services.sessions.findActiveSessionByToken(sessionToken))
      ) {
        return next();
      }

      response
        .set({
          'Cache-Control': 'private, no-store',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
          // Chromium sends Origin: null on form POST with no-referrer.
          'Referrer-Policy': 'same-origin',
        })
        .send(LOGIN_PAGE);
    },
  );

  app.post(LOGIN_PATH, async (request, response) => {
    response.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    const deny = () =>
      response
        .status(403)
        .type('text')
        .send(
          'Unable to sign in. Check your Cloudflare Access account and Twenty invitation.',
        );

    if (
      request.headers.origin !== config.origin ||
      request.headers.host !== new URL(config.origin).host
    ) {
      return deny();
    }

    let email;
    try {
      email = await verifiedEmail(
        request.headers['cf-access-jwt-assertion'],
        config,
      );
    } catch {
      return deny();
    }

    try {
      const destination = await signIn(email, config.owner, services);

      if (!destination) return deny();

      const referringPage = URL.parse(request.headers.referer);
      if (
        destination.startsWith('/verify?') &&
        referringPage?.origin === config.origin &&
        WORKSPACE_PATH.test(referringPage.pathname)
      ) {
        return response.redirect(
          303,
          destination +
            '&returnToPath=' +
            encodeURIComponent(referringPage.pathname),
        );
      }

      return response.redirect(303, destination);
    } catch {
      return response
        .status(503)
        .type('text')
        .send('Twenty sign-in unavailable. Please try again.');
    }
  });
}

function install(app, config) {
  const { UseGuards } = require('@nestjs/common');
  const { getRepositoryToken } = require('@nestjs/typeorm');
  const {
    AuthResolver,
  } = require('./dist/engine/core-modules/auth/auth.resolver');
  const {
    AuthService,
  } = require('./dist/engine/core-modules/auth/services/auth.service');
  const {
    SignInUpService,
  } = require('./dist/engine/core-modules/auth/services/sign-in-up.service');
  const {
    SsoExchangeTokenService,
  } = require('./dist/engine/core-modules/auth/token/services/sso-exchange-token.service');
  const {
    LoginTokenService,
  } = require('./dist/engine/core-modules/auth/token/services/login-token.service');
  const {
    UserService,
  } = require('./dist/engine/core-modules/user/services/user.service');
  const {
    UserWorkspaceService,
  } = require('./dist/engine/core-modules/user-workspace/user-workspace.service');
  const {
    WorkspaceEntity,
  } = require('./dist/engine/core-modules/workspace/workspace.entity');
  const {
    TwentyConfigService,
  } = require('./dist/engine/core-modules/twenty-config/twenty-config.service');

  const {
    UserSessionService,
  } = require('./dist/engine/core-modules/user-session/services/user-session.service');
  const {
    UserSessionCookieService,
  } = require('./dist/engine/core-modules/user-session/services/user-session-cookie.service');

  if (app.get(TwentyConfigService).get('IS_MULTIWORKSPACE_ENABLED')) {
    throw new Error('Cloudflare Access requires a single workspace');
  }

  const {
    FrontendService,
  } = require('./dist/engine/core-modules/frontend/frontend.service');
  const frontend = app.get(FrontendService);

  frontend.template = frontend.template.replace(
    '</head>',
    SESSION_RECOVERY + '</head>',
  );

  const {
    UserResolver,
  } = require('./dist/engine/core-modules/user/user.resolver');

  // AUTH_PASSWORD_ENABLED hides the controls but does not guard the mutations.
  function denyMutation(resolver, name) {
    const descriptor = Object.getOwnPropertyDescriptor(
      resolver.prototype,
      name,
    );

    if (!descriptor) throw new Error('Incompatible Twenty auth resolver');

    UseGuards({ canActivate: () => false })(
      resolver.prototype,
      name,
      descriptor,
    );
  }

  // Self-service email changes would reassign the identity used by Access.
  denyMutation(UserResolver, 'updateUserEmail');
  for (const name of [
    'signIn',
    'getLoginTokenFromCredentials',
    'signUp',
    'signUpInWorkspace',
    'emailPasswordResetLink',
    'updatePasswordViaResetToken',
  ]) {
    denyMutation(AuthResolver, name);
  }

  registerRoutes(app.getHttpAdapter().getInstance(), config, {
    cookies: app.get(UserSessionCookieService),
    sessions: app.get(UserSessionService),
    users: app.get(UserService),
    memberships: app.get(UserWorkspaceService),
    workspaces: app.get(getRepositoryToken(WorkspaceEntity)),
    auth: app.get(AuthService),
    signups: app.get(SignInUpService),
    exchanges: app.get(SsoExchangeTokenService),
    logins: app.get(LoginTokenService),
  });
}

if (require.main === module) {
  const { NestFactory } = require('@nestjs/core');
  const config = configuration(process.env);
  const create = NestFactory.create;

  // The production image owns bootstrap. Register before Nest builds GraphQL and the SPA fallback.
  NestFactory.create = async function (...args) {
    NestFactory.create = create;
    const app = await create.apply(this, args);

    install(app, config);

    return app;
  };
  require('./dist/main');
}

module.exports = { configuration, registerRoutes };
