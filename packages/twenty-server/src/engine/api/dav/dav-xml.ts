import { SaxesParser } from 'saxes';
import { isDefined } from 'twenty-shared/utils';

export const DAV = 'DAV:';
export const CARD = 'urn:ietf:params:xml:ns:carddav';
const CALENDAR_SERVER = 'http://calendarserver.org/ns/';

export class DavError extends Error {
  constructor(
    readonly status: number,
    readonly condition?: string,
  ) {
    super();
  }
}

export const normalizeXmlText = (value: string) =>
  value.replace(
    /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
    '\uFFFD',
  );

export const xmlText = (value: string) =>
  normalizeXmlText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#13;');

export type DavElement = {
  namespace: string;
  attributes: Record<string, string>;
  name: string;
  text: string;
  children: DavElement[];
};

export const child = (element: DavElement, name: string, namespace = DAV) =>
  element.children.find(
    (item) => item.namespace === namespace && item.name === name,
  );

export const parseDavXml = (body: string): DavElement => {
  const parser = new SaxesParser({ xmlns: true });
  const stack: DavElement[] = [];
  let root: DavElement | undefined;
  let count = 0;

  parser.on('doctype', () => {
    throw new DavError(400);
  });
  parser.on('opentag', ({ uri, local, attributes }) => {
    if (
      ++count > 4096 ||
      uri.length > 512 ||
      local.length > 256 ||
      stack.length > 20 ||
      !/^[a-zA-Z_][\w.-]*$/.test(local)
    ) {
      throw new DavError(400);
    }

    const element = {
      attributes: Object.fromEntries(
        Object.values(attributes).map((attribute) => [
          attribute.name,
          attribute.value,
        ]),
      ),
      namespace: uri,
      name: local,
      text: '',
      children: [],
    };

    root ??= element;
    stack[stack.length - 1]?.children.push(element);
    stack.push(element);
  });
  const append = (value: string) => {
    const current = stack[stack.length - 1];

    if (isDefined(current)) {
      current.text += value;
    }
  };

  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => {
    stack.pop();
  });
  try {
    parser.write(body).close();
  } catch {
    throw new DavError(400);
  }

  if (!isDefined(root)) {
    throw new DavError(400);
  }

  return root;
};

export const principalPath = (memberId: string) =>
  '/dav/principals/' + memberId + '/';

export const href = (path: string) => '<D:href>' + xmlText(path) + '</D:href>';
export const multistatus = (responses: Iterable<string>) => {
  const parts = [
    '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="' +
      CARD +
      '" xmlns:CS="' +
      CALENDAR_SERVER +
      '">',
  ];
  let remaining = 16 * 1024 * 1024;

  for (const response of responses) {
    remaining -= Buffer.byteLength(response);
    if (remaining < 0) {
      throw new DavError(507);
    }
    parts.push(response);
  }

  return parts.join('') + '</D:multistatus>';
};

export const missingResource = (path: string) =>
  '<D:response>' +
  href(path) +
  '<D:status>HTTP/1.1 404 Not Found</D:status></D:response>';

const namespaces = new Map([
  [DAV, 'D'],
  [CARD, 'C'],
  [CALENDAR_SERVER, 'CS'],
]);

// RFC 3744 §5 excludes access control properties from an ordinary DAV:allprop.
export const requestsPrivileges = (request: DavElement) => {
  const properties = child(request, 'prop') ?? child(request, 'include');

  return (
    isDefined(properties) &&
    isDefined(child(properties, 'current-user-privilege-set'))
  );
};

export const propertyResponse = (
  path: string,
  request: DavElement,
  properties: Record<string, string>,
) => {
  const namesOnly = isDefined(child(request, 'propname'));
  const requested = child(request, 'prop')?.children;
  const found: string[] = [];
  const missing: string[] = [];

  if (isDefined(requested)) {
    const seen = new Set<string>();

    for (const { name, namespace } of requested) {
      const identifier = namespace + ' ' + name;
      if (seen.has(identifier)) {
        continue;
      }
      seen.add(identifier);
      const key = namespaces.get(namespace) + ':' + name;

      if (Object.prototype.hasOwnProperty.call(properties, key)) {
        found.push(key);
      } else {
        missing.push('<' + name + ' xmlns="' + xmlText(namespace) + '"/>');
      }
    }
  } else {
    found.push(
      ...Object.keys(properties).filter(
        (key) =>
          namesOnly ||
          (key !== 'C:address-data' &&
            (key !== 'D:current-user-privilege-set' ||
              requestsPrivileges(request))),
      ),
    );
  }

  const success = found
    .map((key) =>
      namesOnly
        ? '<' + key + '/>'
        : '<' + key + '>' + properties[key] + '</' + key + '>',
    )
    .join('');
  const propstat = (xml: string, status: string) =>
    '<D:propstat><D:prop>' +
    xml +
    '</D:prop><D:status>HTTP/1.1 ' +
    status +
    '</D:status></D:propstat>';

  return (
    '<D:response>' +
    href(path) +
    (success || !missing.length ? propstat(success, '200 OK') : '') +
    (missing.length ? propstat(missing.join(''), '404 Not Found') : '') +
    '</D:response>'
  );
};
