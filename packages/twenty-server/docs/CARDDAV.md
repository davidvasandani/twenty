# Connect Contacts to Twenty People

This opt-in endpoint serves one People book per account. Each device signs in as a particular workspace member and sees that member's People. Deleting a card soft-deletes the Person in Twenty for everyone. Removing the account from a device only removes the local copy.

## Enable a workspace

1. In Settings → Data model → People, add the following optional custom fields. Check the API names and leave the values empty on existing people. Enable uniqueness on each text field before issuing credentials. The database constraints prevent duplicates even when two devices create a contact simultaneously.

   | API name | Type | Unique | Purpose |
   | --- | --- | --- | --- |
   | `cardDavUid` | Text | Yes | Client UID |
   | `cardDavHref` | Text | Yes | Client resource filename |
   | `cardDavData` | JSON (`RAW_JSON`) | No | Formatted names, labels, extra name parts and postal addresses |

2. Reserve these fields for sync. Restrict `cardDavData` as contact information. Allow reading the three fields plus name, emails and phones for each sync member. Editors also need update permission on those fields. Twenty checks the live membership, workspace status, object, field and record permissions. With partial field access an operation can fail. Grant create and delete separately as appropriate.
3. Use the workspace UUID and that user's **workspace member** record UUID from the workspace. The latter differs from the User and UserWorkspace IDs.
4. On a trusted admin terminal run the following once per device. Save the password in the device's password manager. Keep only the digest on the server.

   ```sh
   node -e "const c=require('node:crypto'), p=c.randomBytes(32).toString('base64url'); console.log({password:p,sha256:c.createHash('sha256').update(p).digest('hex')})"
   ```

5. Put the device entries in a private JSON file outside the web root. Replace every example value. Use a unique login per device and a new random password, never a human password.

   ```json
   [
     {
       "login": "alex-iphone",
       "sha256": "<64 lowercase hex digits>",
       "workspaceId": "<workspace UUID>",
       "workspaceMemberId": "<member UUID>",
       "defaultCountry": "US",
       "services": ["carddav"]
     }
   ]
   ```

6. Mount its parent directory read-only on each server, set `DAV_CREDENTIALS_FILE=/run/twenty/dav/devices.json` and restart the HTTP servers. Leave this environment variable unset to disable DAV. To revoke a device, remove its entry and atomically replace the file on every replica. New requests reread the file. Use `[]` to revoke all devices. Keep the same login bound to the same member for its lifetime. Use a new account when changing workspaces.

## HTTPS and discovery

Use a trusted TLS certificate. Never send Basic credentials over plaintext. Forward both `/.well-known/carddav` and `/dav/` (including descendants) to Twenty before any SPA fallback, interactive SSO or CORS handler. Configure TRUST_PROXY for the trusted proxy so absolute URLs use the public scheme. Keep the path, trailing slash, original host, request body and method. Pass Authorization, Depth, Content-Type, If-Match and If-None-Match in, and Location, DAV, Allow, ETag, WWW-Authenticate and 207 responses out. Disable caching and body or authorization logging. Rate-limit failed logins. Allow bodies up to 1 MiB. Keep normalized cards and extension metadata within 1 MiB each and custom labels within 256 UTF-8 bytes. If using a dedicated DAV hostname route its root to /dav/ for clients that probe / directly.

Example inside an nginx TLS server block, with a private upstream named twenty_server.

```nginx
location = /.well-known/carddav { return 307 /dav/; }
location ^~ /dav/ {
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Authorization $http_authorization;
    proxy_cache off;
    client_max_body_size 1m;
    proxy_pass http://twenty_server;
}
```

Twenty handles the [well-known redirect](https://www.rfc-editor.org/rfc/rfc6764#section-6) itself if the proxy forwards it. A credentialed PROPFIND to /dav/ returns the current principal. Its addressbook-home-set leads to the People collection. Test both paths without putting a password in shell history.

```sh
curl -i -X PROPFIND https://contacts.example.org/.well-known/carddav
curl -i -u alex-iphone -X PROPFIND -H 'Depth: 0' https://contacts.example.org/dav/
```

Expect 307 and 207 respectively. A 401 indicates a missing or rejected credential. Check the proxy and device entry. A 403 can indicate access restrictions or a rejected card. For a 500 check the file, all UUIDs and digests, and the three People fields.

## Apple setup and refresh

- On [iPhone](https://support.apple.com/guide/iphone/iph7edacccf9/ios), open Settings → Apps → Contacts → Contacts Accounts → Add Account → Other → Add CardDAV Account. Enter the public hostname, device login and password. Enable SSL. Under Contacts Accounts → Fetch New Data, choose a schedule. Automatic fetch can wait until charging on Wi-Fi.
- On [Mac](https://support.apple.com/guide/contacts/adbk27096/mac), use Contacts → Add Account → Other Contacts Account and choose CardDAV with manual settings. Use the same host and a separate device login. If needed use port 443 and path /dav/. Choose Fetch in Contacts → Settings → Accounts.
- Refresh is client-initiated. The server exposes a collection tag and per-card ETags. Clients compare a depth-one listing or addressbook-query with their cached hrefs and fetch changed cards by GET or addressbook-multiget. Missing hrefs indicate deletion or lost access. There is no push or sync-token journal. Multistatus responses are limited to 16 MiB. On 507, fetch ETags and use smaller multiget batches. Computing the book tag scans visible contacts, so plan for household-sized books.

## Edit permissions in Contacts

Request `DAV:current-user-privilege-set` explicitly with PROPFIND on the
People collection at depth 1. Check the property status inside each
response. An HTTP 207 alone can include a 404 for a missing property.

An editable card reports `write` and `write-content`. On the book, `bind`
allows creation and `unbind` indicates soft deletion across visible cards.
A member who can edit only some People can see different privileges on
individual cards. Read-only members receive no write privileges. Twenty
rechecks permissions and preconditions on every PUT and DELETE.

## Data and conflicts

Twenty accepts and emits UTF-8 vCard 3.0 only. Both submitted and normalized cards are limited to 1,024 properties. Supported fields are UID, structured and formatted names, multiple EMAIL, TEL and ADR values with TYPE and grouped Apple X-ABLabel. Editing the structured name in Twenty regenerates the display name. International phone numbers are normalized. Use plain UTF-8 and possible phone numbers without extensions. Set the optional `defaultCountry` to a two-letter uppercase country code for national numbers, or use international numbers starting with +. Notes, gifts, preferences, photos and other unsupported properties are ignored on input and omitted on output. Edits replace all supported fields and keep unrelated CRM data. Existing People have stable IDs starting with `twenty-`, reserved for the server. Client filenames must be simple ASCII names ending in .vcf.

Use If-None-Match: * for creation. GET the canonical card and ETag after PUT because Twenty normalizes the data. Send that exact strong ETag in If-Match for edits and deletes. A wildcard is insufficient. Refetch on 412, supply a missing condition on 428, and reconcile identity or unique-field conflicts on 409. Do not blindly retry overwrites.

## Run the CardDAV test client

From the repository root with dependencies installed, point the client at the public origin of a test workspace. Use a separate DAV device login. The client discovers the People book through `/.well-known/carddav` and reports the number of visible cards. It requires HTTPS outside loopback and keeps credentials on the configured origin.

```bash
export CARDDAV_URL=https://contacts.example.org
export CARDDAV_USERNAME=test-device
read -rs -p 'Device password: ' CARDDAV_PASSWORD
export CARDDAV_PASSWORD
node --import tsx packages/twenty-server/scripts/carddav-e2e.ts
```

For a full round trip use a **disposable workspace** and a member with create, update and delete permissions. Writes can trigger real workflows. The client creates a unique Person, reads back labeled fields, edits the name, expects a stale write to fail with 412, checks two syncs for duplicates, then soft-deletes the Person and checks that it disappears. The Person remains in Twenty’s trash.

```bash
node --import tsx packages/twenty-server/scripts/carddav-e2e.ts --write
unset CARDDAV_PASSWORD
```

In CI, supply the password as a masked environment secret and check the command's exit code. A failed check exits nonzero. The client attempts cleanup using the test UID and ETag. If interrupted or denied access, check the printed `e2e-<uuid>.vcf` filename against `cardDavHref` for a leftover test Person.

## Verification

Run `npx jest --runInBand --config=packages/twenty-server/jest.config.mjs packages/twenty-server/src/engine/api/dav/__tests__/carddav.spec.ts` after building twenty-shared. This runs the command-line client and protocol tests against the HTTP server with a simulated workspace repository.

Physical Apple verification is pending. Use a disposable workspace behind the production-style TLS proxy.

1. Add both accounts and confirm only People appears. Choose that book when creating a test contact on iPhone. Include two labeled emails, phones and addresses. Refresh Mac and verify one Person in Twenty.
2. Change a label and surname on Mac. Refresh iPhone. Change a phone in Twenty. Refresh both twice and verify the UID, fields and single copy.
3. Delete on iPhone. Refresh Mac, verify the Person is in Twenty's trash, then remove and re-add the account. The deleted contact must stay absent.
4. Repeat with a read-only member and another workspace. Confirm edits fail and no private data appears. Revoke one device, verify its next fetch returns 401, and confirm the other device still syncs.
