'use strict';

const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { request } = require('node:http');
const { test } = require('node:test');
const express = require('express');
const { SignJWT } = require('jose');
const { configuration, registerRoutes } = require('./access.cjs');

const environment = {
  SERVER_URL: 'https://people.example.com',
  ACCESS_TEAM_DOMAIN: 'https://example.cloudflareaccess.com',
  ACCESS_ALLOWED_EMAILS: 'owner@example.com,guest@example.com',
  ACCESS_OWNER_EMAIL: 'owner@example.com',
  ACCESS_AUDIENCE: 'a'.repeat(64),
};
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const owner = environment.ACCESS_OWNER_EMAIL;
const guest = 'guest@example.com';

function assertion(claims = {}, key = privateKey) {
  return new SignJWT({
    email: owner,
    sub: 'person',
    type: 'app',
    iss: environment.ACCESS_TEAM_DOMAIN,
    aud: [environment.ACCESS_AUDIENCE],
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '1m')
    .sign(key);
}

async function fixture(context, { workspace, user, member, invitation } = {}) {
  const app = express();
  const events = [];
  registerRoutes(
    app,
    { ...configuration(environment), keys: publicKey },
    {
      cookies: {
        extractSessionTokenFromRequest: (request) => request.headers.cookie,
      },
      sessions: {
        findActiveSessionByToken: (token) =>
          token === '__Host-twenty-session=active',
      },
      users: {
        findUserByEmail: async (email) => {
          events.push(email);
          return user;
        },
      },
      workspaces: { find: async () => (workspace ? [workspace] : []) },
      memberships: { checkUserWorkspaceExists: async () => member },
      auth: {
        findInvitationForSignInUp: async ({ email }) =>
          email === guest ? invitation : undefined,
        formatUserDataPayload: (data) => ({ userData: data }),
        signInUp: async (data) => events.push(data),
      },
      signups: {
        signUpWithoutWorkspace: async (data) => {
          events.push(data);
          return { id: 'new' };
        },
      },
      exchanges: {
        generateSsoExchangeToken: async (data) => {
          events.push(data);
          return { token: 'setup' };
        },
      },
      logins: {
        generateLoginToken: async (...args) => {
          events.push(args);
          return { token: 'login' };
        },
      },
    },
  );
  app.use((_request, response) => response.send('Twenty'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());

  function send(path, headers, method = 'GET') {
    return new Promise((resolve, reject) => {
      request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          method,
          path,
          headers,
        },
        (response) => {
          let body = '';
          response.on('data', (chunk) => (body += chunk));
          response.on('end', () =>
            resolve({ status: response.statusCode, body, ...response.headers }),
          );
        },
      )
        .on('error', reject)
        .end();
    });
  }

  const login = (token, headers) =>
    send(
      '/auth/cloudflare-access',
      {
        host: 'people.example.com',
        origin: environment.SERVER_URL,
        'cf-access-authenticated-user-email': owner,
        'cf-access-jwt-assertion': token,
        ...headers,
      },
      'POST',
    );

  return { events, login, send };
}

test('configuration must bind an owner, issuer, audience and HTTPS origin', () => {
  for (const key of Object.keys(environment)) {
    assert.throws(() => configuration({ ...environment, [key]: '' }));
  }
});

test('entry and invitation offer SSO while callbacks, health and active sessions pass through', async (context) => {
  const { send } = await fixture(context);
  for (const path of [
    '/',
    '/welcome',
    '/invite/hash',
    '/auth/cloudflare-access',
    '/objects/people',
    '/object/person/id',
    '/settings/profile',
  ]) {
    const entry = await send(path);
    assert.equal(entry['referrer-policy'], 'same-origin');
    assert.match(entry.body, /Continue with Cloudflare Access/);
  }
  for (const path of [
    '/healthz',
    '/verify?loginToken=test',
    '/welcome?access=setup',
  ]) {
    assert.equal((await send(path)).body, 'Twenty');
  }
  assert.match(
    (await send('/welcome', { cookie: '__Host-twenty-session=expired' })).body,
    /Continue with Cloudflare Access/,
  );
  assert.equal(
    (await send('/', { cookie: '__Host-twenty-session=active' })).body,
    'Twenty',
  );
});

test('denies untrusted identities and cross-site requests before account lookup', async (context) => {
  const { login, events } = await fixture(context);
  const otherKey = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  }).privateKey;
  for (const claims of [
    { aud: 'other' },
    { iss: 'https://other.cloudflareaccess.com' },
    { exp: 1 },
    { email: 'other@example.com' },
    { email: undefined },
    { type: 'service' },
    { sub: '' },
  ]) {
    assert.equal((await login(await assertion(claims))).status, 403);
  }
  assert.equal((await login('')).status, 403);
  assert.equal((await login(await assertion({}, otherKey))).status, 403);
  assert.equal(
    (await login(await assertion(), { origin: 'https://other.example.com' }))
      .status,
    403,
  );
  assert.equal(
    (await login(await assertion(), { host: 'other.example.com' })).status,
    403,
  );
  assert.deepEqual(events, []);
});

test('only the verified owner can start setup', async (context) => {
  const { login, events } = await fixture(context);
  assert.equal((await login(await assertion({ email: guest }))).status, 403);
  const result = await login(await assertion({ email: owner.toUpperCase() }));
  assert.equal(result.status, 303);
  assert.equal(result.location, '/welcome?access=setup#ssoExchangeToken=setup');
  assert.equal(result['cache-control'], 'no-store');
  assert.deepEqual(events, [
    guest,
    owner,
    { email: owner, isEmailAlreadyVerified: true },
    { userId: 'new', authProvider: 'sso' },
  ]);
});

test('only membership or a matching invitation permits workspace sign-in', async (context) => {
  const workspace = { id: 'crm' };
  const user = { id: 'person' };
  const token = await assertion({ email: guest });
  for (const options of [
    {},
    { user },
    { invitation: { revokedAt: new Date() } },
    { user: { ...user, disabled: true }, member: true },
    { user: { ...user, canImpersonate: true }, invitation: {} },
  ]) {
    const { login } = await fixture(context, { workspace, ...options });
    assert.equal((await login(token)).status, 403);
  }
  const returning = await fixture(context, { workspace, user, member: true });
  assert.equal(
    (await returning.login(token)).location,
    '/verify?loginToken=login',
  );
  assert.deepEqual(returning.events, [guest, [guest, 'crm', 'sso']]);
  const invitation = { id: 'invite' };
  const invited = await fixture(context, { workspace, invitation });
  assert.equal(
    (await invited.login(token)).location,
    '/verify?loginToken=login',
  );
  assert.deepEqual(invited.events, [
    guest,
    {
      userData: { email: guest, isEmailAlreadyVerified: true },
      invitation,
      workspace,
      authParams: { provider: 'sso' },
    },
    [guest, 'crm', 'sso'],
  ]);
});

test('resumes only same-origin workspace paths', async (context) => {
  const { login } = await fixture(context, {
    workspace: { id: 'crm' },
    user: { id: 'owner' },
    member: true,
  });
  const token = await assertion();
  for (const referer of [
    'https://other.example.com/objects/people',
    'https://people.example.com//other.example.com',
    'https://people.example.com/welcome',
  ]) {
    assert.equal(
      (await login(token, { referer })).location,
      '/verify?loginToken=login',
    );
  }
  assert.equal(
    (
      await login(token, {
        referer: 'https://people.example.com/objects/people?secret=xyz',
      })
    ).location,
    '/verify?loginToken=login&returnToPath=%2Fobjects%2Fpeople',
  );
});
