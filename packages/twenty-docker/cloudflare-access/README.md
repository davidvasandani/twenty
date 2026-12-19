# Cloudflare Access for the single-workspace Docker image

This opt-in entry point targets the production Twenty v2.63.0 server. It uses
that image's Nest services and installed jose package. Stock builds and the
worker do not load it. Recheck the image contract before updating either pin.

Mount access.cjs read-only at /app/packages/twenty-server/access.cjs and
set the server command to `["node", "access.cjs"]`. Keep the image entrypoint.
Use an HTTPS SERVER_URL without a trailing slash, IS_MULTIWORKSPACE_ENABLED
and AUTH_PASSWORD_ENABLED both false, and these server environment variables.

| Variable | Value |
| --- | --- |
| ACCESS_TEAM_DOMAIN | HTTPS origin of the Cloudflare Access team |
| ACCESS_AUDIENCE | Application audience tag |
| ACCESS_ALLOWED_EMAILS | Comma-separated human identities |
| ACCESS_OWNER_EMAIL | Allowed identity responsible for first setup |

Protect **all** routes with Access. Keep the origin private. Preserve Host,
Origin and the signed Cf-Access-Jwt-Assertion on POST /auth/cloudflare-access.
Strip the assertion elsewhere. Do not log credentials, redirect locations
or query strings. Leave Twenty's own session and verification routes intact.

Open / or /welcome and choose Continue. The owner can set up the workspace.
Invite others by their exact email in Twenty. An invitation link alone is
insufficient. SSO uses Twenty's own onboarding, one-time tokens and second
factor. The adapter disables self-service email changes because email is
the account key. Sign out of both Twenty and Access before changing users.
After session expiry or a failed exchange, use the sign-in link on /welcome
to retry. The link leaves two-factor challenges in place.

## Verification

Run `node --test access.test.cjs` with the image dependencies, for example
by mounting both files in the server directory and overriding the image
entrypoint with node. The tests use local signing keys and stubbed services.
For a release check, start the real image with disposable PostgreSQL and Redis,
check /healthz, enroll the owner and redeem the setup fragment once. Confirm
password mutations fail, a returning member reaches /verify, and an uninvited
identity is refused. Verify sign-out and an invitation before rollout.
