import { z } from 'zod';

export const participantIds = z
  .array(z.uuid().toLowerCase())
  .min(1)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length);

export const lifeEventInput = z
  .strictObject({
    type: z.enum(['call', 'visit', 'dinner', 'graduation', 'other']),
    occurredOn: z.iso.date().refine((day) => !day.startsWith('0000')),
    summary: z.string().trim().min(1).max(2000),
    personIds: participantIds,
    personIdentities: z.record(z.uuid(), z.uuid()),
    participated: z.boolean(),
    inPerson: z.boolean(),
  })
  .refine(
    ({ personIds, personIdentities }) =>
      Object.keys(personIdentities).length === personIds.length &&
      personIds.every((id) => id in personIdentities),
  );

export type LifeEventInput = z.infer<typeof lifeEventInput>;
