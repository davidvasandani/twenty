import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { isDefined, isValidCountryCode } from 'twenty-shared/utils';
import { z } from 'zod';

const deviceSchema = z.object({
  login: z.string().regex(/^[a-zA-Z0-9._@-]+$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  workspaceId: z.uuid(),
  workspaceMemberId: z.uuid(),
  defaultCountry: z.string().refine(isValidCountryCode).optional(),
  services: z.array(z.enum(['carddav', 'caldav'])),
});

export type DavMember = Pick<
  z.infer<typeof deviceSchema>,
  'workspaceId' | 'workspaceMemberId' | 'defaultCountry'
>;

export const authenticateDavDevice = async (
  file: string,
  service: 'carddav' | 'caldav',
  authorization?: string,
): Promise<DavMember | undefined> => {
  const encoded = /^Basic ([a-zA-Z0-9+/]+=*)$/i.exec(authorization ?? '')?.[1];

  if (!isDefined(encoded)) {
    return;
  }

  const [login, password, extra] = Buffer.from(encoded, 'base64')
    .toString('utf8')
    .split(':');

  if (!password || isDefined(extra)) {
    return;
  }

  const devices = deviceSchema
    .array()
    .parse(JSON.parse(await readFile(file, 'utf8')));
  const matches = devices.filter((device) => device.login === login);

  if (matches.length !== 1) {
    return;
  }

  const device = matches[0];

  if (
    !device.services.includes(service) ||
    !timingSafeEqual(
      Buffer.from(device.sha256, 'hex'),
      createHash('sha256').update(password).digest(),
    )
  ) {
    return;
  }

  return {
    defaultCountry: device.defaultCountry,
    workspaceId: device.workspaceId,
    workspaceMemberId: device.workspaceMemberId,
  };
};
