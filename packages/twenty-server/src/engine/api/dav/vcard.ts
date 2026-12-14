import { createHash } from 'node:crypto';

import { isNonEmptyString } from '@sniptt/guards';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { isDefined } from 'twenty-shared/utils';
import { z } from 'zod';

export class InvalidCard extends Error {}

export const CARD_FILE = /^[a-zA-Z0-9_-][a-zA-Z0-9._~-]{0,199}\.vcf$/i;
const labelSchema = z.object({
  types: z.array(z.string().regex(/^[a-z0-9-]+$/i)),
  label: z.string().optional(),
});

const extensionSchema = z.object({
  otherNames: z.array(z.string()).max(3),
  emails: z.array(labelSchema.extend({ key: z.string() })),
  phones: z.array(labelSchema.extend({ key: z.string() })),
  addresses: z.array(labelSchema.extend({ parts: z.array(z.string()).max(7) })),
});

type Phone = {
  number: string;
  callingCode?: string | null;
  countryCode?: string | null;
};

export type CardPerson = {
  id: string;
  name: { firstName: string; lastName: string } | null;
  emails: { primaryEmail: string; additionalEmails: string[] | null } | null;
  phones: {
    primaryPhoneNumber: string;
    primaryPhoneCallingCode: string | null;
    primaryPhoneCountryCode: string | null;
    additionalPhones: Phone[] | null;
  } | null;
  cardDavUid?: string | null;
  cardDavHref?: string | null;
  cardDavData?: unknown;
};

const escapeText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&');

const decodeText = (value: string) =>
  value.replace(/\\([nN,;\\])/g, (_, character: string) =>
    character.toLowerCase() === 'n' ? '\n' : character,
  );

const components = (value: string, count: number) => {
  const parts = [''];

  for (let index = 0; index < value.length; index++) {
    if (value[index] === ';') {
      parts.push('');
    } else {
      parts[parts.length - 1] += value[index];
      if (value[index] === '\\' && index + 1 < value.length) {
        parts[parts.length - 1] += value[++index];
      }
    }
  }
  if (parts.length > count) {
    throw new InvalidCard();
  }

  return Array.from({ length: count }, (_, index) =>
    decodeText(parts[index] ?? ''),
  );
};

const parseLine = (line: string) => {
  const separator = line.indexOf(':');
  const [property, ...parameters] = line
    .slice(0, separator)
    .toUpperCase()
    .split(';');
  const [name, group] = property.split('.').reverse();

  if (
    ['N', 'FN', 'UID', 'EMAIL', 'TEL', 'ADR'].includes(name) &&
    parameters.some((parameter) => parameter.startsWith('ENCODING='))
  ) {
    throw new InvalidCard();
  }

  if (separator < 1 || name === 'BEGIN' || name === 'END') {
    throw new InvalidCard();
  }

  const types = parameters
    .filter((parameter) => parameter.startsWith('TYPE='))
    .flatMap((parameter) => parameter.slice(5).replace(/"/g, '').split(','))
    .filter((type) => /^[A-Z0-9-]+$/.test(type));

  return { name, group, types, value: line.slice(separator + 1) };
};

const phoneFromText = (value: string): Phone => {
  const number = value.replace(/^tel:/i, '');
  const parsed = parsePhoneNumberFromString(number, { extract: false });

  if (!isDefined(parsed) || parsed.ext) {
    return { number, callingCode: '', countryCode: '' };
  }

  return {
    number: parsed.nationalNumber,
    callingCode: '+' + parsed.countryCallingCode,
    countryCode: parsed.country ?? '',
  };
};

const labelKey = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const phoneText = (phone: Phone) => (phone.callingCode ?? '') + phone.number;

export const parseCard = (body: string) => {
  const lines = body
    .replace(/\r?\n[ \t]/g, '')
    .trim()
    .split(/\r?\n/);

  if (
    lines.shift()?.toUpperCase() !== 'BEGIN:VCARD' ||
    lines.pop()?.toUpperCase() !== 'END:VCARD' ||
    lines.length > 1024 ||
    /\r(?!\n)|\0/.test(body)
  ) {
    throw new InvalidCard();
  }

  const properties = lines.map(parseLine);
  const values = (name: string) =>
    properties.filter((property) => property.name === name);
  const single = (name: string) => {
    const matches = values(name);

    if (matches.length > 1) {
      throw new InvalidCard();
    }

    return matches[0]?.value ?? '';
  };

  const uid = decodeText(single('UID'));
  const [lastName, firstName, ...otherNames] = components(single('N'), 5);
  const formattedName = decodeText(single('FN'));

  if (
    !['3.0', '4.0'].includes(single('VERSION')) ||
    !uid.trim() ||
    uid.length > 255 ||
    /[\r\n]/.test(uid) ||
    !(formattedName || firstName || lastName)
  ) {
    throw new InvalidCard();
  }

  const labels = new Map(
    values('X-ABLABEL').map(({ group, value }) => [group, decodeText(value)]),
  );
  const labeled = (name: string) =>
    values(name)
      .filter((property) => property.value)
      .map(({ group, types, value }) => ({
        value,
        types,
        label: group ? labels.get(group) : undefined,
      }))
      .sort(
        (left, right) =>
          Number(right.types.includes('PREF')) -
          Number(left.types.includes('PREF')),
      );
  const emailFields = labeled('EMAIL');
  const phoneFields = labeled('TEL');
  const [primaryEmail = '', ...additionalEmails] = emailFields.map((field) =>
    decodeText(field.value).toLowerCase(),
  );
  const numbers = phoneFields.map((field) =>
    phoneFromText(decodeText(field.value)),
  );
  const [primaryPhone, ...additionalPhones] = numbers;

  if (
    [primaryEmail, ...additionalEmails].some(
      (email) => email && !z.email().safeParse(email).success,
    ) ||
    numbers.some((phone) => !/^[+0-9(). #*x-]+$/i.test(phone.number))
  ) {
    throw new InvalidCard();
  }

  return {
    cardDavUid: uid,
    name: { firstName: firstName || (lastName ? '' : formattedName), lastName },
    emails: { primaryEmail, additionalEmails },
    phones: {
      primaryPhoneNumber: primaryPhone?.number ?? '',
      primaryPhoneCallingCode: primaryPhone?.callingCode ?? '',
      primaryPhoneCountryCode: primaryPhone?.countryCode ?? '',
      additionalPhones,
    },
    cardDavData: {
      otherNames,
      emails: emailFields.map(({ value, ...label }) => ({
        ...label,
        key: labelKey(decodeText(value).toLowerCase()),
      })),
      phones: phoneFields.map(({ types, label }, index) => ({
        types,
        label,
        key: labelKey(phoneText(numbers[index])),
      })),
      addresses: labeled('ADR').map(({ value, ...label }) => ({
        ...label,
        parts: components(value, 7),
      })),
    },
  };
};

const foldLine = (line: string) => {
  let result = '';
  let length = 0;

  for (const character of line) {
    const bytes = Buffer.byteLength(character);

    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }

    result += character;
    length += bytes;
  }

  return result;
};

export const cardIdentity = (
  person: Pick<CardPerson, 'id' | 'cardDavUid' | 'cardDavHref'>,
) => ({
  uid: person.cardDavUid || 'twenty-' + person.id,
  file: person.cardDavHref || 'twenty-' + person.id + '.vcf',
});

export const renderCard = (person: CardPerson) => {
  const { uid, file } = cardIdentity(person);
  const data = extensionSchema.parse(
    person.cardDavData ?? {
      otherNames: [],
      emails: [],
      phones: [],
      addresses: [],
    },
  );
  const [middle = '', prefix = '', suffix = ''] = data.otherNames;
  const first = person.name?.firstName ?? '';
  const last = person.name?.lastName ?? '';
  const fullName = [prefix, first, middle, last, suffix]
    .filter(Boolean)
    .join(' ');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'UID:' + escapeText(uid),
    'FN:' + escapeText(fullName || person.emails?.primaryEmail || uid),
    'N:' + [last, first, middle, prefix, suffix].map(escapeText).join(';'),
  ];
  let group = 0;
  const add = (
    name: string,
    value: string,
    metadata?: z.infer<typeof labelSchema>,
  ) => {
    const item = metadata?.label ? 'item' + ++group + '.' : '';
    const types = metadata?.types.length
      ? ';TYPE=' + metadata.types.join(',')
      : '';

    lines.push(item + name + types + ':' + value);

    if (metadata?.label) {
      lines.push(item + 'X-ABLabel:' + escapeText(metadata.label));
    }
  };

  const emails = [
    person.emails?.primaryEmail,
    ...(person.emails?.additionalEmails ?? []),
  ].filter(isNonEmptyString);
  const phones = person.phones;
  const numbers = [
    ...(phones?.primaryPhoneNumber
      ? [
          {
            number: phones.primaryPhoneNumber,
            callingCode: phones.primaryPhoneCallingCode,
          },
        ]
      : []),
    ...(phones?.additionalPhones ?? []),
  ].map(phoneText);

  for (const email of emails) {
    add(
      'EMAIL',
      escapeText(email),
      data.emails.find((field) => field.key === labelKey(email.toLowerCase())),
    );
  }
  for (const number of numbers) {
    add(
      'TEL',
      escapeText(number),
      data.phones.find((field) => field.key === labelKey(number)),
    );
  }
  for (const address of data.addresses) {
    add('ADR', address.parts.map(escapeText).join(';'), address);
  }
  lines.push('END:VCARD', '');

  const body = lines.map(foldLine).join('\r\n');

  return {
    uid,
    file,
    body,
    etag: '"' + createHash('sha256').update(body).digest('hex') + '"',
  };
};
