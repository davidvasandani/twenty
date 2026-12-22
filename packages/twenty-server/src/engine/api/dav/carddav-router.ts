import { createHash } from 'node:crypto';

import {
  type ErrorRequestHandler,
  type Request,
  type Response,
  Router,
  text,
} from 'express';
import { isDefined } from 'twenty-shared/utils';

import {
  authenticateDavDevice,
  type DavMember,
} from 'src/engine/api/dav/dav-auth';
import {
  CARD,
  DAV,
  DavError,
  type DavElement,
  child,
  href,
  missingResource,
  multistatus,
  parseDavXml,
  principalPath,
  propertyResponse,
  requestsPrivileges,
  xmlText,
} from 'src/engine/api/dav/dav-xml';
import {
  type PeopleBook,
  type WithPeopleBook,
} from 'src/engine/api/dav/people-book';
import {
  CARD_FILE,
  MAX_CARD_PROPERTIES,
  InvalidCard,
  decodeText,
  parseCard,
  renderCard,
  selectCardProperties,
} from 'src/engine/api/dav/vcard';

import { getRequestBaseUrl } from 'src/utils/get-request-base-url.util';

type Card = ReturnType<typeof renderCard> & { canUpdate?: boolean };
type DavResult = {
  status: number;
  body?: string;
  headers?: Record<string, string>;
};

const MAX_CARD_BYTES = 1024 * 1024;
const VCARD = 'text/vcard; charset=utf-8';
const XML = 'application/xml; charset=utf-8';
const METHODS = 'OPTIONS, PROPFIND, REPORT, GET, HEAD, PUT, DELETE';
const REPORTS = ['addressbook-query', 'addressbook-multiget']
  .map(
    (name) =>
      '<D:supported-report><D:report><C:' +
      name +
      '/></D:report></D:supported-report>',
  )
  .join('');

const matches = (condition: string, etag?: string, weak = false) =>
  isDefined(etag) &&
  condition.split(',').some((value) => {
    const tag = value.trim();

    return tag === '*' || (weak ? tag.replace(/^W\//, '') : tag) === etag;
  });

const cardRequest = async (
  request: Request,
  book: PeopleBook,
  file: string,
  defaultCountry?: string,
): Promise<DavResult> => {
  const method = request.method;
  const reading = method === 'GET' || method === 'HEAD';

  if (!reading && method !== 'PUT' && method !== 'DELETE') {
    throw new DavError(405);
  }

  const person = await book.find(file, !reading);
  const current = person && renderCard(person);
  const ifMatch = request.get('If-Match');
  const ifNoneMatch = request.get('If-None-Match');

  if (isDefined(ifMatch) && !matches(ifMatch, current?.etag)) {
    throw new DavError(412);
  }

  if (
    isDefined(current) &&
    isDefined(ifNoneMatch) &&
    matches(ifNoneMatch, current.etag, true)
  ) {
    return { status: reading ? 304 : 412, headers: { ETag: current.etag } };
  }

  if (reading) {
    if (!isDefined(current)) {
      throw new DavError(404);
    }

    return {
      status: 200,
      headers: { 'Content-Type': VCARD, ETag: current.etag },
      body: current.body,
    };
  }

  if (
    isDefined(current) &&
    !ifMatch?.split(',').some((tag) => tag.trim() === current.etag)
  ) {
    throw new DavError(428);
  }

  if (method === 'DELETE') {
    if (!isDefined(person)) {
      throw new DavError(404);
    }

    await book.remove(person.id);

    return { status: 204 };
  }

  if (!request.is(['text/vcard', 'text/x-vcard', 'text/plain'])) {
    throw new DavError(415);
  }

  const fields = {
    ...parseCard(request.body ?? '', person, defaultCountry),
    cardDavHref: file,
  };
  const canonical = renderCard({ id: person?.id ?? '', ...fields });

  if (
    canonical.propertyCount > MAX_CARD_PROPERTIES ||
    Buffer.byteLength(JSON.stringify(fields.cardDavData)) > MAX_CARD_BYTES ||
    Buffer.byteLength(canonical.body) > MAX_CARD_BYTES
  ) {
    throw new DavError(413);
  }

  if (isDefined(person)) {
    if (current?.uid !== fields.cardDavUid) {
      throw new DavError(403, 'no-uid-conflict');
    }

    await book.update(person.id, fields);

    return { status: 204 };
  }

  if (file.startsWith('twenty-') || fields.cardDavUid.startsWith('twenty-')) {
    throw new DavError(403, 'no-uid-conflict');
  }

  await book.insert(fields);

  return { status: 201, headers: { Location: request.path } };
};

const addressDataSelection = (request: DavElement) => {
  const properties = child(request, 'prop');
  const data = properties && child(properties, 'address-data', CARD);

  if (!data) {
    return;
  }
  const contentType = data.attributes['content-type'] ?? 'text/vcard';
  if (
    contentType.toLowerCase() !== 'text/vcard' ||
    (data.attributes.version ?? '3.0') !== '3.0'
  ) {
    throw new DavError(403, 'supported-address-data');
  }
  const names = new Set<string>();
  for (const property of data.children) {
    if (
      property.namespace !== CARD ||
      property.name !== 'prop' ||
      !property.attributes.name ||
      property.attributes.novalue === 'yes'
    ) {
      throw new DavError(403, 'supported-address-data');
    }
    names.add(property.attributes.name.toUpperCase());
  }
  return names;
};

const privilegeSet = (
  canUpdate = false,
  book?: { canCreate: boolean; canRemove: boolean },
) =>
  [
    'read',
    'read-current-user-privilege-set',
    ...(canUpdate ? ['write-content'] : []),
    ...(book?.canCreate ? ['bind'] : []),
    ...(book?.canRemove ? ['unbind'] : []),
    ...(canUpdate && (!book || (book.canCreate && book.canRemove))
      ? ['write']
      : []),
  ]
    .map((name) => '<D:privilege><D:' + name + '/></D:privilege>')
    .join('');

const cardProperties = (card: Card, names?: Set<string>) => ({
  'D:current-user-privilege-set': privilegeSet(card.canUpdate),
  'D:resourcetype': '',
  'D:getetag': xmlText(card.etag),
  'D:getcontenttype': VCARD,
  'D:getcontentlength': String(Buffer.byteLength(card.body)),
  'C:address-data': names
    ? xmlText(names.size ? selectCardProperties(card.body, names) : card.body)
    : '',
});

const queryFilter = (report: DavElement) => {
  const filter = child(report, 'filter', CARD);

  if (!filter?.children.length) {
    return () => true;
  }

  const predicates = filter.children.map((property) => {
    const name = property.attributes.name?.toUpperCase();

    if (
      property.namespace !== CARD ||
      property.name !== 'prop-filter' ||
      !name ||
      property.children.length > 1
    ) {
      throw new DavError(403, 'supported-filter');
    }

    const test = property.children[0];

    if (
      test &&
      (test.namespace !== CARD ||
        !['is-not-defined', 'text-match'].includes(test.name))
    ) {
      throw new DavError(403, 'supported-filter');
    }

    return (lines: string[]) => {
      const values = lines.filter(
        (line) =>
          line.split(/[:;]/, 1)[0].split('.').pop()?.toUpperCase() === name,
      );

      if (test?.name === 'is-not-defined') {
        return !values.length;
      }

      if (!test) {
        return values.length > 0;
      }

      const search = test.text.toLowerCase();
      const matched = values.some((line) => {
        const value = decodeText(
          line.slice(line.indexOf(':') + 1),
        ).toLowerCase();

        switch (test.attributes['match-type'] ?? 'contains') {
          case 'equals':
            return value === search;
          case 'starts-with':
            return value.startsWith(search);
          case 'ends-with':
            return value.endsWith(search);
          case 'contains':
            return value.includes(search);
          default:
            throw new DavError(403, 'supported-filter');
        }
      });

      return test.attributes['negate-condition'] === 'yes' ? !matched : matched;
    };
  });

  return (card: Card) => {
    const lines = card.body.replace(/\r\n /g, '').split('\r\n');

    return filter.attributes.test === 'allof'
      ? predicates.every((predicate) => predicate(lines))
      : predicates.some((predicate) => predicate(lines));
  };
};

function* reportResponses(
  report: DavElement,
  collection: string,
  cards: Card[],
  baseUrl: string,
  names?: Set<string>,
) {
  if (report.namespace !== CARD) {
    throw new DavError(403);
  }
  if (report.name === 'addressbook-query') {
    const matchesFilter = queryFilter(report);

    for (const card of cards) {
      if (matchesFilter(card)) {
        yield propertyResponse(
          collection + card.file,
          report,
          cardProperties(card, names),
        );
      }
    }
    return;
  }
  if (report.name !== 'addressbook-multiget') {
    throw new DavError(403);
  }

  const byPath = new Map(cards.map((card) => [collection + card.file, card]));
  const origin = new URL(baseUrl).origin;
  const seen = new Set<string>();

  for (const item of report.children) {
    if (item.namespace !== DAV || item.name !== 'href') {
      continue;
    }
    const reference = item.text.trim();
    const url = URL.canParse(reference, baseUrl)
      ? new URL(reference, baseUrl)
      : undefined;

    if (
      !url ||
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      yield missingResource(reference);
      continue;
    }

    const path = url.pathname;
    if (seen.has(path)) {
      continue;
    }
    seen.add(path);
    const card = byPath.get(path);

    yield card
      ? propertyResponse(path, report, cardProperties(card, names))
      : missingResource(path);
  }
}

const handleDav = async (
  request: Request,
  { workspaceMemberId: memberId, defaultCountry }: DavMember,
  book: PeopleBook,
): Promise<DavResult> => {
  const principal = principalPath(memberId);
  const home = '/dav/addressbooks/' + memberId + '/';
  const collection = home + 'people/';
  const path = request.path;
  const file = path.startsWith(collection) ? path.slice(collection.length) : '';
  const resource = path.endsWith('/') ? path : path + '/';

  if (
    !CARD_FILE.test(file) &&
    !['/dav/', principal, home, collection].includes(resource)
  ) {
    throw new DavError(404);
  }

  if (request.method === 'OPTIONS') {
    return { status: 200 };
  }

  if (file && request.method !== 'PROPFIND') {
    return cardRequest(request, book, file, defaultCountry);
  }

  const report = request.method === 'REPORT';

  if (report ? resource !== collection : request.method !== 'PROPFIND') {
    throw new DavError(405);
  }

  const root = parseDavXml(request.body || '<propfind xmlns="DAV:"/>');
  const depth = request.get('Depth') ?? '0';

  if (
    !report &&
    (root.namespace !== DAV ||
      root.name !== 'propfind' ||
      !['0', '1'].includes(depth))
  ) {
    throw new DavError(400);
  }

  const names = addressDataSelection(root);
  const needsPrivileges = requestsPrivileges(root);
  const result = (responses: Iterable<string>): DavResult => ({
    status: 207,
    body: multistatus(responses),
    headers: { 'Content-Type': XML },
  });

  if (file) {
    const person = await book.find(file, false);

    if (!person) {
      throw new DavError(404);
    }

    const permissions = needsPrivileges
      ? await book.permissions([person.id])
      : undefined;

    return result([
      propertyResponse(
        path,
        root,
        cardProperties(
          {
            ...renderCard(person),
            canUpdate: permissions?.editableIds.has(person.id),
          },
          names,
        ),
      ),
    ]);
  }

  const common = {
    'D:current-user-privilege-set': privilegeSet(),
    'D:current-user-principal': href(principal),
    'D:principal-URL': href(principal),
    'C:addressbook-home-set': href(home),
    'D:resourcetype': '<D:collection/>',
  };

  if (resource === principal || resource === '/dav/') {
    return result([
      propertyResponse(resource, root, {
        ...common,
        'D:resourcetype':
          resource === principal ? '<D:principal/>' : '<D:collection/>',
      }),
    ]);
  }

  const responses: string[] = [];

  if (resource === home) {
    responses.push(propertyResponse(home, root, common));
    if (depth === '0') {
      return result(responses);
    }
  }

  const people = await book.list();
  const permissions = needsPrivileges
    ? await book.permissions(people.map(({ id }) => id))
    : undefined;
  const cards = people.map((person) => ({
    ...renderCard(person),
    canUpdate: permissions?.editableIds.has(person.id),
  }));

  if (cards.some((card) => !CARD_FILE.test(card.file))) {
    throw new DavError(409);
  }

  if (report) {
    return result(
      reportResponses(
        root,
        collection,
        cards,
        getRequestBaseUrl(request),
        names,
      ),
    );
  }

  const ctag = createHash('sha256');

  for (const card of cards) {
    ctag.update(card.file).update(card.etag);
  }

  responses.push(
    propertyResponse(collection, root, {
      ...common,
      'D:current-user-privilege-set': privilegeSet(
        permissions?.canUpdate,
        permissions,
      ),
      'D:resourcetype': '<D:collection/><C:addressbook/>',
      'D:displayname': 'People',
      'D:supported-report-set': REPORTS,
      'CS:getctag': ctag.digest('hex'),
      'C:supported-address-data':
        '<C:address-data-type content-type="text/vcard" version="3.0"/>',
    }),
  );

  function* listing() {
    yield* responses;
    if (resource === collection && depth === '1') {
      for (const card of cards) {
        yield propertyResponse(
          collection + card.file,
          root,
          cardProperties(card, names),
        );
      }
    }
  }

  return result(listing());
};

const handleError: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  _next,
) => {
  const failure =
    error instanceof DavError
      ? error
      : error instanceof InvalidCard
        ? new DavError(403, 'valid-address-data')
        : error instanceof Error &&
            'status' in error &&
            (error.status === 413 || error.status === 415)
          ? new DavError(error.status)
          : new DavError(500);

  if (failure.status === 401) {
    response.set(
      'WWW-Authenticate',
      'Basic realm="Twenty DAV", charset="UTF-8"',
    );
  }
  response.status(failure.status);
  if (failure.condition) {
    response
      .type(XML)
      .end(
        '<D:error xmlns:D="DAV:" xmlns:C="' +
          CARD +
          '"><C:' +
          failure.condition +
          '/></D:error>',
      );
  } else {
    response.end();
  }
};

export const createCardDavRouter = (
  credentialsFile: string,
  withBook: WithPeopleBook,
) => {
  const router = Router();

  router.all('/.well-known/carddav', (_request, response) => {
    response.redirect(307, '/dav/');
  });

  router.use(
    '/dav',
    text({ type: () => true, limit: MAX_CARD_BYTES, inflate: false }),
  );
  const serve = async (request: Request, response: Response) => {
    response.set({
      'Cache-Control': 'private, no-store',
      DAV: '1, addressbook',
      Allow: METHODS,
    });

    if (request.get('Origin')) {
      throw new DavError(403);
    }

    const member = await authenticateDavDevice(
      credentialsFile,
      'carddav',
      request.get('Authorization'),
    );

    if (!member) {
      throw new DavError(401);
    }

    const result = await withBook(member, (book) =>
      handleDav(request, member, book),
    );

    response.status(result.status).set(result.headers ?? {});
    if (isDefined(result.body)) {
      response.set('Content-Length', String(Buffer.byteLength(result.body)));
    }
    response.end(request.method === 'HEAD' ? undefined : result.body);
  };
  router.all(/^\/dav(?:\/.*)?$/, (request, response, next) => {
    serve(request, response).catch(next);
  });
  router.use(handleError);

  return router;
};
