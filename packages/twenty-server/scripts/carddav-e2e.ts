import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

import { createDAVClient } from 'tsdav';

const sampleCard = (uid: string, surname: string) =>
  [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'UID:' + uid,
    'FN:Test ' + surname,
    'N:' + surname + ';Test;;;',
    'EMAIL;TYPE=HOME:' + uid + '@example.org',
    'EMAIL;TYPE=WORK:' + uid + '@example.net',
    'TEL;TYPE=CELL:+12025550145',
    'TEL;TYPE=HOME:+442079460123',
    'ADR;TYPE=HOME:;;1 Main St;New York;NY;10001;USA',
    'item1.ADR;TYPE=WORK:;;Rue de la Paix;Paris;;75001;France',
    'item1.X-ABLabel:Studio',
    'END:VCARD',
  ].join('\r\n');

class CheckFailed extends Error {}

const expectStatus = (response: Response, expected: number) => {
  if (response.status !== expected) {
    throw new CheckFailed(
      `Expected HTTP ${expected}, received ${response.status}`,
    );
  }
};

const run = async () => {
  const { values } = parseArgs({
    options: { write: { type: 'boolean' }, help: { type: 'boolean' } },
  });
  const { CARDDAV_URL, CARDDAV_USERNAME, CARDDAV_PASSWORD } = process.env;
  if (values.help || !CARDDAV_URL || !CARDDAV_USERNAME || !CARDDAV_PASSWORD) {
    process.stdout.write(
      'Set CARDDAV_URL, CARDDAV_USERNAME and CARDDAV_PASSWORD. Run node --import tsx packages/twenty-server/scripts/carddav-e2e.ts [--write] to check People. Only --write creates, edits and deletes a test Person.\n',
    );
    process.exitCode = values.help ? 0 : 1;
    return;
  }

  const server = new URL(CARDDAV_URL);
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(server.hostname);
  if (
    server.href !== server.origin + '/' ||
    !(server.protocol === 'https:' || (local && server.protocol === 'http:'))
  ) {
    throw new CheckFailed('Use an HTTPS origin or a loopback HTTP origin');
  }

  // tsdav retries discovery at the origin root, which can mask a DAV failure with a SPA response.
  let discoveryError: CheckFailed | undefined;
  const client = await createDAVClient({
    serverUrl: server.origin,
    credentials: { username: CARDDAV_USERNAME, password: CARDDAV_PASSWORD },
    defaultAccountType: 'carddav',
    fetch: async (input, options) => {
      if (discoveryError) {
        throw discoveryError;
      }
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== server.origin) {
        discoveryError = new CheckFailed('Refused cross-origin DAV request');
        throw discoveryError;
      }
      if (url.pathname === '/') {
        throw new CheckFailed(
          'DAV discovery failed. Refused site root fallback',
        );
      }

      const discovery = url.pathname === '/.well-known/carddav';
      const response = await fetch(input, {
        ...options,
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      }).catch(() => {
        const failure = new CheckFailed(
          `${options?.method} request failed. Check connectivity and TLS`,
        );
        if (discovery || options?.method === 'PROPFIND') {
          discoveryError = failure;
        }
        throw failure;
      });
      if (discovery || options?.method === 'PROPFIND') {
        const expected = discovery ? 307 : 207;
        const location = response.headers.get('location')?.trim();
        if (
          response.status !== expected ||
          (discovery && (!location || !URL.canParse(location, server)))
        ) {
          discoveryError = new CheckFailed(
            `${options?.method} failed during discovery (HTTP ${response.status})`,
          );
          throw discoveryError;
        }
      } else if (options?.method === 'REPORT') {
        expectStatus(response, 207);
      }
      return response;
    },
  });
  const books = await client.fetchAddressBooks();
  const [addressBook] = books;
  if (
    books.length !== 1 ||
    addressBook?.displayName !== 'People' ||
    !addressBook.ctag
  ) {
    throw new CheckFailed('Missing People address book or collection tag');
  }

  const query = {
    url: addressBook.url,
    depth: '1',
    props: { 'd:getetag': {} },
  } as const;
  const listing = await client.addressBookQuery(query);
  if (listing.some((entry) => !entry.href || !entry.props?.getetag)) {
    throw new CheckFailed('Missing card URL or ETag');
  }
  process.stdout.write(`Discovered People (${listing.length} cards)\n`);
  if (!values.write) {
    return;
  }

  const uid = 'e2e-' + randomUUID();
  const filename = uid + '.vcf';
  const url = new URL(filename, addressBook.url).href;
  const findTestCard = () =>
    client.addressBookQuery({
      ...query,
      filters: {
        'prop-filter': {
          _attributes: { name: 'UID' },
          'text-match': { _attributes: { 'match-type': 'equals' }, _text: uid },
        },
      },
    });

  const read = async () => {
    const cards = await client.fetchVCards({ addressBook, objectUrls: [url] });
    const [card] = cards;
    const data: unknown = card?.data;
    if (
      cards.length !== 1 ||
      card.url !== url ||
      !card.etag ||
      typeof data !== 'string' ||
      !data.split(/\r?\n/).includes('UID:' + uid)
    ) {
      throw new CheckFailed('Expected the test UID, URL and ETag on readback');
    }
    return { url, etag: card.etag, data };
  };

  const original = sampleCard(uid, 'CardDAV');
  const updated = sampleCard(uid, 'Updated');
  process.stdout.write(`Creating ${filename}\n`);
  expectStatus(
    await client.createVCard({
      addressBook,
      filename,
      vCardString: original + '\r\n',
    }),
    201,
  );
  let current: Awaited<ReturnType<typeof read>> | undefined;
  try {
    const initial = await read();
    current = initial;
    if (initial.data.trim() !== original) {
      throw new CheckFailed('Initial vCard fields did not round-trip');
    }
    expectStatus(
      await client.updateVCard({
        vCard: { ...initial, data: updated + '\r\n' },
      }),
      204,
    );
    current = undefined;
    current = await read();
    if (current.etag === initial.etag || current.data.trim() !== updated) {
      throw new CheckFailed('Expected updated fields and a new ETag');
    }
    expectStatus(await client.updateVCard({ vCard: initial }), 412);
    for (let pass = 0; pass < 2; pass++) {
      const matches = await findTestCard();
      if (
        matches.length !== 1 ||
        matches[0].props?.getetag !== current.etag ||
        new URL(matches[0].href ?? '', addressBook.url).href !== url
      ) {
        throw new CheckFailed('Expected one unchanged test card after resync');
      }
    }
    process.stdout.write('Verified update, stale write rejection and resync\n');
  } finally {
    const vCard = current ?? (await read());
    expectStatus(await client.deleteVCard({ vCard }), 204);
  }
  if ((await findTestCard()).length !== 0) {
    throw new CheckFailed('Test card still visible after deletion');
  }
  process.stdout.write('Verified deletion after resync\n');
};

run().catch((error: unknown) => {
  const message =
    error instanceof CheckFailed
      ? error.message
      : 'Check arguments, connectivity and DAV discovery';
  process.stderr.write(`CardDAV check failed. ${message}\n`);
  process.exitCode = 1;
});
