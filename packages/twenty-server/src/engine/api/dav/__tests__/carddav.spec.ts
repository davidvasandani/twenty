import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import express from 'express';
import { createDAVClient } from 'tsdav';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { type FindOperator } from 'typeorm';

import { createCardDavRouter } from 'src/engine/api/dav/carddav-router';
import { type DavMember } from 'src/engine/api/dav/dav-auth';
import { parseDavXml } from 'src/engine/api/dav/dav-xml';
import { createPeopleBook } from 'src/engine/api/dav/people-book';
import { type CardPerson, renderCard } from 'src/engine/api/dav/vcard';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContextService } from 'src/engine/core-modules/user-workspace/services/user-workspace-auth-context.service';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/permissions/permissions.exception';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { type WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';

const WORKSPACE = randomUUID();
const EDITOR = randomUUID();
const READER = randomUUID();
const OTHER = randomUUID();
const PASSWORD = randomUUID();
const CARD = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'UID:device-id',
  'FN:Alex Lee',
  'N:Lee;Alex;Q;Dr.;Jr.',
  'EMAIL;TYPE=HOME:alex@example.org',
  'item1.EMAIL;TYPE=WORK:office@example.org',
  'item1.X-ABLabel:Studio',
  'TEL;TYPE=CELL:+1 202 555 0145',
  'TEL;TYPE=HOME:+442079460123',
  'ADR;TYPE=HOME:;;1 Main\\; Apt 2;New York;NY;10001;USA',
  'item2.ADR;TYPE=WORK:;;Rue de la Paix;Paris;;75001;France',
  'item2.X-ABLabel:Bureau',
  'NOTE:private',
  'X-GIFT-IDEAS:private',
  'X-PREFERENCES:private',
  'END:VCARD',
  '',
].join('\r\n');

const device = (
  login: string,
  workspaceMemberId: string,
  workspaceId = WORKSPACE,
) => ({
  login,
  workspaceMemberId,
  workspaceId,
  defaultCountry: 'US',
  services: ['carddav'],
  sha256: createHash('sha256').update(PASSWORD).digest('hex'),
});

describe('People CardDAV', () => {
  let server: Server;
  let serverUrl: string;
  let directory: string;
  let file: string;
  let simulatedFailure: 'discovery' | 'redirect' | 'readback' | undefined;
  const people = new Map<string, CardPerson>();
  const protectedIds = new Set<string>();
  let restrictedColumn: string | undefined;
  const request = (
    path: string,
    method: string,
    login = 'editor',
    headers = {},
    body?: string,
  ) =>
    fetch(serverUrl + path, {
      method,
      headers: {
        Authorization:
          'Basic ' + Buffer.from(login + ':' + PASSWORD).toString('base64'),
        ...headers,
      },
      body,
    });
  const collection = (member = EDITOR) =>
    '/dav/addressbooks/' + member + '/people/';

  beforeAll(async () => {
    jest.useRealTimers();
    directory = await mkdtemp(join(tmpdir(), 'twenty-dav-'));
    file = join(directory, 'devices.json');

    const memberships = {
      resolveWorkspaceMember: async (member: DavMember) => ({
        ...member,
        type: 'user',
        workspace: {
          id: member.workspaceId,
          activationStatus: WorkspaceActivationStatus.ACTIVE,
        },
      }),
    } as unknown as UserWorkspaceAuthContextService;

    const orm = {
      executeTransactionInWorkspaceContext: async (
        work: (scope: WorkspaceTransactionScope) => Promise<unknown>,
      ) => {
        const context = getWorkspaceAuthContext();
        const records =
          context.workspace.id === WORKSPACE
            ? people
            : new Map<string, CardPerson>();
        const requireWrite = (columns: string[] = []) => {
          if (
            context.type !== 'user' ||
            context.workspaceMemberId !== EDITOR ||
            (restrictedColumn && columns.includes(restrictedColumn))
          ) {
            throw new PermissionsException(
              'Denied',
              PermissionsExceptionCode.PERMISSION_DENIED,
            );
          }
        };

        return work({
          getRepository: () => ({
            isReadDisabled: async () => false,
            validateWriteIsPermitted: async ({
              updatedColumns,
            }: {
              updatedColumns: string[];
            }) => requireWrite(updatedColumns),
            applyWriteRowLevelPermissions: async (query: {
              excludedIds: Set<string>;
            }) => {
              query.excludedIds = protectedIds;
            },
            createQueryBuilder: () => ({
              select() {
                return this;
              },
              orderBy() {
                return this;
              },
              getMany: async () => [...records.values()],
              where(criteria: {
                id?: string | FindOperator<string[]>;
                cardDavHref?: string;
              }) {
                return {
                  excludedIds: new Set<string>(),
                  async getMany() {
                    const ids = criteria.id;
                    if (!ids || typeof ids === 'string') {
                      throw new Error('Expected a batch of person IDs');
                    }
                    return [...records.values()].filter(
                      ({ id }) =>
                        ids.value.includes(id) && !this.excludedIds.has(id),
                    );
                  },
                  forUpdate() {
                    return this;
                  },
                  getOne: async () =>
                    [...records.values()].find((person) =>
                      criteria.id
                        ? person.id === criteria.id
                        : person.cardDavHref === criteria.cardDavHref,
                    ),
                };
              },
            }),
            insert: async (fields: CardPerson) => {
              requireWrite();
              if (
                [...records.values()].some(
                  (person) =>
                    person.cardDavUid === fields.cardDavUid ||
                    (fields.emails?.primaryEmail != null &&
                      fields.emails.primaryEmail ===
                        person.emails?.primaryEmail),
                )
              ) {
                throw new TwentyOrmException(
                  'Duplicate',
                  TwentyOrmExceptionCode.DUPLICATE_ENTRY_DETECTED,
                );
              }
              const id = randomUUID();

              records.set(id, { ...fields, id });
            },
            update: async (id: string, fields: CardPerson) => {
              requireWrite();
              records.set(id, { ...records.get(id), ...fields, id });

              return { affected: 1 };
            },
            softDelete: async (id: string) => {
              requireWrite();

              return { affected: Number(records.delete(id)) };
            },
          }),
        } as unknown as WorkspaceTransactionScope);
      },
    } as unknown as WorkspaceOrmManager;

    const app = express();

    app.use((request, response, next) => {
      if (simulatedFailure === 'discovery' || simulatedFailure === 'redirect') {
        if (request.path === '/.well-known/carddav') {
          if (simulatedFailure === 'redirect') {
            response.status(307).set('Location', 'https://[').end();
            return;
          }
          request.socket.destroy();
          return;
        }
        if (request.path === '/') {
          request.url = '/dav/';
        }
      }
      if (
        simulatedFailure === 'readback' &&
        request.method === 'REPORT' &&
        people.size > 0
      ) {
        simulatedFailure = undefined;
        response.sendStatus(503);
        return;
      }
      next();
    });
    app.use(createCardDavRouter(file, createPeopleBook(memberships, orm)));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    serverUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  });

  beforeEach(async () => {
    simulatedFailure = undefined;
    restrictedColumn = undefined;
    protectedIds.clear();
    people.clear();
    await writeFile(
      file,
      JSON.stringify([
        device('editor', EDITOR),
        device('reader', READER),
        device('other', OTHER, randomUUID()),
        { ...device('calendar', EDITOR), services: ['caldav'] },
      ]),
    );
  });

  afterAll(async () => {
    server.close();
    await rm(directory, { recursive: true });
  });

  const runClient = (username: string, args: string[] = [], url = serverUrl) =>
    promisify(execFile)(
      process.execPath,
      [
        '--import',
        'tsx',
        join(__dirname, '../../../../../scripts/carddav-e2e.ts'),
        ...args,
      ],
      {
        env: {
          CARDDAV_URL: url,
          CARDDAV_USERNAME: username,
          CARDDAV_PASSWORD: PASSWORD,
        },
      },
    );

  it('runs the CLI read-only by default and removes only its own test Person in write mode', async () => {
    const id = randomUUID();
    const existing = {
      id,
      name: { firstName: 'Existing', lastName: 'Person' },
      emails: null,
      phones: null,
    };

    people.set(id, existing);

    const { stdout } = await runClient('reader');

    expect(stdout).toContain('Discovered People (1 cards)');
    expect(stdout).not.toContain('Existing');

    const result = await runClient('editor', ['--write']);

    expect(result.stdout).toContain('Verified deletion after resync');
    expect(people).toEqual(new Map([[id, existing]]));
  });

  it('exits unsuccessfully on denied writes and revoked credentials', async () => {
    await expect(runClient('reader', ['--write'])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('403'),
    });
    await expect(runClient('revoked')).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('401'),
    });
    expect(people.size).toBe(0);
  });

  it('cleans up the test Person if the first readback fails', async () => {
    simulatedFailure = 'readback';

    await expect(runClient('editor', ['--write'])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('503'),
    });
    expect(people.size).toBe(0);
  });

  it.each(['discovery', 'redirect'] as const)(
    'reports a broken %s even if the site root serves DAV',
    async (failure) => {
      simulatedFailure = failure;

      expect((await request('/', 'PROPFIND')).status).toBe(207);
      await expect(runClient('reader')).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining('CardDAV check failed'),
      });
    },
  );

  it('refuses to forward device credentials to a different discovery origin', async () => {
    const redirect = express();

    redirect.use((_request, response) =>
      response.redirect(307, serverUrl + '/dav/'),
    );
    const proxy = redirect.listen(0, '127.0.0.1');

    try {
      await once(proxy, 'listening');
      const origin =
        'http://127.0.0.1:' + (proxy.address() as AddressInfo).port;

      await expect(runClient('editor', [], origin)).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining('cross-origin'),
      });
    } finally {
      proxy.close();
    }
  });

  it('discovers and resyncs the same People book through an independent CardDAV client', async () => {
    const client = await createDAVClient({
      serverUrl,
      credentials: { username: 'editor', password: PASSWORD },
      defaultAccountType: 'carddav',
    });
    const [addressBook] = await client.fetchAddressBooks();

    expect(addressBook.url).toBe(serverUrl + collection());
    expect(addressBook.displayName).toBe('People');
    expect(
      (
        await client.createVCard({
          addressBook,
          filename: 'alex.vcf',
          vCardString: CARD,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await client.createVCard({
          addressBook,
          filename: 'alex.vcf',
          vCardString: CARD,
        })
      ).status,
    ).toBe(412);

    expect(
      (
        await client.createVCard({
          addressBook,
          filename: 'duplicate.vcf',
          vCardString: CARD,
        })
      ).status,
    ).toBe(409);

    const [card] = await client.fetchVCards({ addressBook });

    expect(card.data).toContain('UID:device-id');
    expect(card.data).toContain('N:Lee;Alex;Q;Dr.;Jr.');
    expect(card.data).toContain('EMAIL;TYPE=HOME:alex@example.org');
    expect(card.data).toContain('EMAIL;TYPE=WORK:office@example.org');
    expect(card.data).toContain('X-ABLabel:Studio');
    expect(card.data).toContain('TEL;TYPE=CELL:+12025550145');
    expect(card.data).toContain('TEL;TYPE=HOME:+442079460123');
    expect(card.data).toContain('1 Main\\; Apt 2');
    expect(card.data).toContain('Rue de la Paix');
    expect(card.data).toContain('X-ABLabel:Bureau');
    expect(card.data).not.toContain('private');
    expect(JSON.stringify([...people.values()])).not.toContain('private');
    expect((await client.fetchAddressBooks())[0].ctag).not.toBe(
      addressBook.ctag,
    );
    expect(
      (
        await client.updateVCard({
          vCard: { ...card, data: CARD.replace('Lee;Alex', 'Lee;Alice') },
        })
      ).status,
    ).toBe(204);
    expect((await client.updateVCard({ vCard: card })).status).toBe(412);
    expect((await client.deleteVCard({ vCard: card })).status).toBe(412);
    const cards = await client.fetchVCards({ addressBook });

    expect(cards).toHaveLength(1);
    expect(cards[0].data).toContain('UID:device-id');
    expect(cards[0].data).toContain('Lee;Alice');
    expect(cards[0].etag).not.toBe(card.etag);
    expect((await client.deleteVCard({ vCard: cards[0] })).status).toBe(204);
    expect(await client.fetchVCards({ addressBook })).toEqual([]);
    expect((await client.fetchAddressBooks())[0].ctag).toBe(addressBook.ctag);
  });

  it('isolates workspaces and refuses revoked, out-of-scope and read-only writes', async () => {
    const path = collection() + 'a.vcf';

    expect(
      (await request(path, 'PUT', 'editor', { 'If-None-Match': '*' }, CARD))
        .status,
    ).toBe(201);
    const readerPath = collection(READER) + 'a.vcf';
    const read = await request(readerPath, 'GET', 'reader');
    const condition = { 'If-Match': read.headers.get('etag') };

    expect(read.status).toBe(200);
    expect(
      (await request(readerPath, 'PUT', 'reader', condition, CARD)).status,
    ).toBe(403);
    expect(
      (await request(readerPath, 'DELETE', 'reader', condition)).status,
    ).toBe(403);
    expect(
      (await request(collection(READER) + 'b.vcf', 'PUT', 'reader', {}, CARD))
        .status,
    ).toBe(403);
    expect((await request(path, 'GET', 'other')).status).toBe(404);
    expect(
      (await request(collection(OTHER) + 'a.vcf', 'GET', 'other')).status,
    ).toBe(404);
    expect((await request(path, 'GET', 'calendar')).status).toBe(401);
    expect(
      (
        await request(path, 'GET', 'editor', {
          'If-None-Match': condition['If-Match'],
        })
      ).status,
    ).toBe(304);
    expect((await request(path, 'PUT', 'editor', {}, CARD)).status).toBe(428);
    await writeFile(file, '[]');
    expect((await request(path, 'GET')).status).toBe(401);
    expect((await request(path, 'DELETE', 'editor', condition)).status).toBe(
      401,
    );
    expect(people.size).toBe(1);
  });

  it('shares ordinary contact fields without changing the card or ETag for gift details', async () => {
    const id = randomUUID();
    const contact = {
      id,
      name: { firstName: 'Alex', lastName: 'Lee' },
      emails: { primaryEmail: 'alex@example.org', additionalEmails: [] },
      phones: null,
    };
    const details = {
      ...contact,
      preferences: 'Avoid nuts',
      gifts: [
        {
          title: 'Book',
          notes: 'Signed',
          link: 'https://example.org/shop',
          occasion: 'Graduation',
          status: 'bought',
        },
      ],
    };

    people.set(id, details);
    const card = renderCard(contact);

    expect(renderCard(details)).toEqual(card);
    const response = await request(
      collection(READER) + card.file,
      'GET',
      'reader',
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('etag')).toBe(card.etag);
    expect(await response.text()).toBe(card.body);
    expect(card.body).toContain('alex@example.org');
  });

  it('preserves native identity and handles Unicode folding without property injection', async () => {
    const id = randomUUID();
    const person = {
      id,
      name: { firstName: 'José'.repeat(30), lastName: 'A\r\nNOTE:private' },
      emails: null,
      phones: null,
      notes: 'CRM note',
      giftIdeas: 'gift',
      preferences: 'preference',
    };

    people.set(id, person);
    const path = collection() + 'twenty-' + id + '.vcf';
    const response = await request(path, 'GET');
    const body = await response.text();

    expect(body).toContain('UID:twenty-' + id);
    expect(body.replace(/\r\n /g, '')).toContain(person.name.firstName);
    expect(body).not.toMatch(/\r\nNOTE:|CRM note|gift|preference/);
    expect(
      body.split('\r\n').every((line) => Buffer.byteLength(line) <= 75),
    ).toBe(true);
    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          { 'If-Match': renderCard(person).etag },
          body,
        )
      ).status,
    ).toBe(204);
    expect(people.get(id)).toMatchObject({
      notes: 'CRM note',
      giftIdeas: 'gift',
      preferences: 'preference',
    });
  });

  const privileges = async (path: string, login = 'editor', depth = '0') => {
    const response = await request(
      path,
      'PROPFIND',
      login,
      { Depth: depth },
      '<propfind xmlns="DAV:"><prop><current-user-privilege-set/></prop></propfind>',
    );

    expect(response.status).toBe(207);
    const xml = await response.text();

    expect(xml).not.toContain('404 Not Found');
    return parseDavXml(xml).children.map((resource) => {
      const properties = resource.children.find(
        ({ name }) => name === 'propstat',
      );
      const set = properties?.children[0].children[0];

      expect(set?.name).toBe('current-user-privilege-set');
      return set?.children.map((privilege) => privilege.children[0].name);
    });
  };

  it('reports book membership and card writes separately during discovery', async () => {
    const read = ['read', 'read-current-user-privilege-set'];
    const path = collection() + 'a.vcf';

    expect((await request(path, 'PUT', 'editor', {}, CARD)).status).toBe(201);
    expect(
      await privileges(collection().replace('people/', ''), 'editor', '1'),
    ).toEqual([read, [...read, 'write-content', 'bind', 'unbind', 'write']]);
    expect(await privileges(path)).toEqual([
      [...read, 'write-content', 'write'],
    ]);
    expect(await privileges(collection(READER) + 'a.vcf', 'reader')).toEqual([
      read,
    ]);
    expect(await privileges(collection(READER), 'reader', '1')).toEqual([
      read,
      read,
    ]);
  });

  it('includes card privileges in multiget without granting book operations on a card', async () => {
    const path = collection() + 'a.vcf';

    expect((await request(path, 'PUT', 'editor', {}, CARD)).status).toBe(201);
    const response = await request(
      collection(),
      'REPORT',
      'editor',
      {},
      '<addressbook-multiget xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:">' +
        '<d:prop><d:current-user-privilege-set/><d:getetag/></d:prop>' +
        '<d:href>' +
        path +
        '</d:href></addressbook-multiget>',
    );

    expect(response.status).toBe(207);
    const body = await response.text();

    expect(body).toContain('<D:write-content/>');
    expect(body).toContain('<D:getetag>');
    expect(body).not.toMatch(/<D:(un)?bind\/|404 Not Found/);
  });

  it('withholds writes for restricted rows and fields without hiding readable cards', async () => {
    const read = ['read', 'read-current-user-privilege-set'];
    const id = randomUUID();
    const otherId = randomUUID();
    for (const personId of [id, otherId]) {
      people.set(personId, {
        id: personId,
        name: null,
        emails: null,
        phones: null,
      });
    }
    protectedIds.add(id);
    const path = collection() + 'twenty-' + otherId + '.vcf';

    expect(await privileges(collection(), 'editor', '1')).toEqual([
      [...read, 'write-content', 'bind'],
      read,
      [...read, 'write-content', 'write'],
    ]);
    restrictedColumn = 'phonesPrimaryPhoneNumber';
    expect(await privileges(path)).toEqual([read]);
    expect(await privileges(collection())).toEqual([read]);
  });

  it('omits privileges from allprop unless explicitly included', async () => {
    const find = async (include: string) =>
      (
        await request(
          collection(),
          'PROPFIND',
          'editor',
          {},
          '<propfind xmlns="DAV:"><allprop/>' + include + '</propfind>',
        )
      ).text();

    expect(await find('')).not.toContain('current-user-privilege-set');
    expect(
      await find('<include><current-user-privilege-set/></include>'),
    ).toContain('<D:write/>');
  });

  it('fails closed on discovery without a credential and on unsupported request bodies', async () => {
    const unauthorized = await fetch(serverUrl + '/dav/', {
      method: 'PROPFIND',
    });

    expect(unauthorized.status).toBe(401);
    expect(unauthorized.headers.get('www-authenticate')).toContain('Basic');
    expect((await request('/dav/', 'OPTIONS')).headers.get('dav')).toContain(
      'addressbook',
    );
    expect(
      (
        await request(
          collection() + 'a.vcf',
          'PUT',
          'editor',
          { 'Content-Type': 'application/json' },
          CARD,
        )
      ).status,
    ).toBe(415);
    expect(
      (
        await request(
          collection() + 'a.vcf',
          'PUT',
          'editor',
          {},
          'x'.repeat(1024 * 1024 + 1),
        )
      ).status,
    ).toBe(413);
    expect(people.size).toBe(0);
  });

  it('rejects malformed cards and XML, and reports absent resources individually', async () => {
    expect(
      (await request(collection() + 'a.vcf', 'PUT', 'editor', {}, CARD + CARD))
        .status,
    ).toBe(403);
    expect(
      (
        await request(
          collection(),
          'PROPFIND',
          'editor',
          {},
          '<!DOCTYPE x><x/>',
        )
      ).status,
    ).toBe(400);
    const result = await request(
      collection(),
      'REPORT',
      'editor',
      {},
      '<addressbook-multiget xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:href>/other.vcf</d:href></addressbook-multiget>',
    );

    expect(result.status).toBe(207);
    expect(await result.text()).toContain('404 Not Found');
  });

  it('preserves custom display names and repeated values until a CRM name changes', async () => {
    const path = collection() + 'names.vcf';
    const body = CARD.replace('FN:Alex Lee', 'FN:Lee\\, Alex (Work)')
      .replace('office@example.org', 'alex@example.org')
      .replace('+442079460123', '+12025550145');

    expect((await request(path, 'PUT', 'editor', {}, body)).status).toBe(201);
    const result = await (await request(path, 'GET')).text();

    expect(result).toContain('FN:Lee\\, Alex (Work)');
    expect(result).toContain('EMAIL;TYPE=WORK:alex@example.org');
    expect(result).toContain('TEL;TYPE=HOME:+12025550145');
    expect(result).toContain('TEL;TYPE=CELL:+12025550145');
    const query =
      '<addressbook-query xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><d:getetag/></d:prop><filter><prop-filter name="FN"><text-match>Lee, Alex</text-match></prop-filter></filter></addressbook-query>';

    expect(
      await (await request(collection(), 'REPORT', 'editor', {}, query)).text(),
    ).toContain(path);
    const [person] = people.values();

    person.name = { firstName: 'Taylor', lastName: 'Lee' };
    expect(await (await request(path, 'GET')).text()).toContain(
      'FN:Dr. Taylor Q Lee Jr.',
    );
  });

  it('round-trips unnamed People without saving the generated display name', async () => {
    const id = randomUUID();
    people.set(id, { id, name: null, emails: null, phones: null });
    const path = collection() + 'twenty-' + id + '.vcf';
    const card = await request(path, 'GET');

    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          { 'If-Match': card.headers.get('etag') },
          await card.text(),
        )
      ).status,
    ).toBe(204);
    expect(people.get(id)?.name).toEqual({ firstName: '', lastName: '' });
  });

  it('resolves only same-origin multiget URLs and keeps invalid XML characters out of the book', async () => {
    const path = collection() + 'a.vcf';
    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          {},
          CARD.replace('Alex', 'A\u000blex'),
        )
      ).status,
    ).toBe(403);
    expect((await request(path, 'PUT', 'editor', {}, CARD)).status).toBe(201);
    const [person] = people.values();

    person.name = { firstName: 'A\u000blex', lastName: 'Lee' };
    const report =
      '<addressbook-multiget xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><address-data/></d:prop><d:href>' +
      serverUrl +
      path +
      '</d:href><d:href>https://other.example.org' +
      path +
      '</d:href></addressbook-multiget>';
    const result = await (
      await request(collection(), 'REPORT', 'editor', {}, report)
    ).text();

    expect(result).toContain('404 Not Found');
    expect(result.match(/BEGIN:VCARD/g)).toHaveLength(1);
    expect(result).toContain('A\ufffdlex');
    expect(result).not.toContain('\u000b');
  });
  it('requires a version for mutations and honors projected, deduplicated requests', async () => {
    const path = collection() + 'a.vcf';
    await request(path, 'PUT', 'editor', {}, CARD);
    const wildcard = { 'If-Match': '*' };

    expect((await request(path, 'PUT', 'editor', wildcard, CARD)).status).toBe(
      428,
    );
    expect((await request(path, 'DELETE', 'editor', wildcard)).status).toBe(
      428,
    );
    const id = randomUUID();

    people.set(id, {
      id,
      name: null,
      emails: null,
      phones: null,
      cardDavData: {},
    });
    const report =
      '<addressbook-multiget xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><address-data><prop name="UID"/></address-data><address-data/></d:prop><d:href>' +
      path +
      '</d:href><d:href>' +
      path +
      '</d:href></addressbook-multiget>';
    const body = await (
      await request(collection(), 'REPORT', 'editor', {}, report)
    ).text();

    expect(body.match(/UID:device-id/g)).toHaveLength(1);
    expect(body).not.toMatch(/EMAIL|TEL|ADR/);
    expect(
      (
        await request(
          collection(),
          'REPORT',
          'editor',
          {},
          report.replace('<address-data>', '<address-data version="4.0">'),
        )
      ).status,
    ).toBe(403);
  });

  it('derives preferred numbers and emails from current primary values', async () => {
    const path = collection() + 'a.vcf';
    await request(
      path,
      'PUT',
      'editor',
      {},
      CARD.replace('HOME:alex', 'HOME,PREF:alex').replace(
        'CELL:',
        'CELL,PREF:',
      ),
    );
    const [person] = people.values();
    person.emails = {
      primaryEmail: 'office@example.org',
      additionalEmails: ['alex@example.org'],
    };
    person.phones = {
      primaryPhoneNumber: '2079460123',
      primaryPhoneCallingCode: '+44',
      primaryPhoneCountryCode: 'GB',
      additionalPhones: [{ callingCode: '+1', number: '2025550145' }],
    };
    const body = await (await request(path, 'GET')).text();

    expect(body).toContain('EMAIL;TYPE=WORK,PREF:office@example.org');
    expect(body).toContain('TEL;TYPE=HOME,PREF:+442079460123');
    expect(body).toContain('EMAIL;TYPE=HOME:alex@example.org');
    expect(body).toContain('TEL;TYPE=CELL:+12025550145');
  });
  it('accepts existing internationalized email on edit and rejects oversized grouped labels', async () => {
    const id = randomUUID();
    const path = collection() + 'twenty-' + id + '.vcf';
    people.set(id, {
      id,
      name: { firstName: 'José', lastName: 'Lee' },
      phones: null,
      emails: { primaryEmail: 'josé@example.org', additionalEmails: [] },
    });
    const read = await request(path, 'GET');
    const edited = (await read.text()).replace('N:Lee;', 'N:Diaz;');

    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          { 'If-Match': read.headers.get('etag') },
          edited,
        )
      ).status,
    ).toBe(204);
    expect(people.get(id)?.emails?.primaryEmail).toBe('josé@example.org');
    const repeated = CARD.replace('Studio', 'x'.repeat(10000)).replace(
      'END:VCARD',
      'item1.TEL:1234567\r\n'.repeat(100) + 'END:VCARD',
    );

    expect(
      (await request(collection() + 'new.vcf', 'PUT', 'editor', {}, repeated))
        .status,
    ).toBe(403);
    expect(people.size).toBe(1);
  });
  it('allows multiple contacts without a primary email in the unique index', async () => {
    for (const uid of ['a', 'b']) {
      const body = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'UID:' + uid,
        'FN:Alex',
        'N:;Alex;;;',
        'END:VCARD',
      ].join('\r\n');

      expect(
        (await request(collection() + uid + '.vcf', 'PUT', 'editor', {}, body))
          .status,
      ).toBe(201);
    }
    expect(people.size).toBe(2);
  });
  it('normalizes national numbers, rejects invalid phones and supports clearing email', async () => {
    const path = collection() + 'a.vcf';

    for (const invalid of [
      CARD.replace('+1 202 555 0145', '---'),
      CARD.replace('+442079460123', 'xxxx'),
    ]) {
      expect((await request(path, 'PUT', 'editor', {}, invalid)).status).toBe(
        403,
      );
    }
    expect(
      (await request(path, 'PUT', 'editor', {}, CARD.replace('+1 202', '202')))
        .status,
    ).toBe(201);
    const read = await request(path, 'GET');
    const body = await read.text();
    expect(body).toContain('+12025550145');
    const cleared = body
      .split('\r\n')
      .filter((line) => !line.includes('EMAIL'))
      .join('\r\n');
    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          { 'If-Match': read.headers.get('etag') },
          cleared,
        )
      ).status,
    ).toBe(204);
    expect([...people.values()][0].emails?.primaryEmail).toBeNull();
  });
  it('rejects unsupported versions and cards that would exceed the property limit on resync', async () => {
    const path = collection() + 'a.vcf';
    const expanded = CARD.replace(
      'END:VCARD',
      'item1.EMAIL:alex@example.org\r\n'.repeat(600) + 'END:VCARD',
    );

    expect((await request(path, 'PUT', 'editor', {}, expanded)).status).toBe(
      413,
    );
    expect(
      (
        await request(
          path,
          'PUT',
          'editor',
          {},
          CARD.replace('VERSION:3.0', 'VERSION:4.0'),
        )
      ).status,
    ).toBe(403);
    expect(people.size).toBe(0);
  });
  it('matches Apple property names case-insensitively in addressbook queries', async () => {
    const path = collection() + 'label.vcf';
    await request(path, 'PUT', 'editor', {}, CARD);
    const query =
      '<addressbook-query xmlns="urn:ietf:params:xml:ns:carddav" xmlns:d="DAV:"><d:prop><d:getetag/></d:prop><filter><prop-filter name="X-ABLabel"><text-match>Studio</text-match></prop-filter></filter></addressbook-query>';

    expect(
      await (await request(collection(), 'REPORT', 'editor', {}, query)).text(),
    ).toContain(path);
    const missing = query.replace(
      '<text-match>Studio</text-match>',
      '<is-not-defined/>',
    );

    expect(
      await (
        await request(collection(), 'REPORT', 'editor', {}, missing)
      ).text(),
    ).not.toContain(path);
  });
});
