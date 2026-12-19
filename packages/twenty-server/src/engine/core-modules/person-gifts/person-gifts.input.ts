import { z } from 'zod';

const text = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .regex(/^[^\u0000]*$/);

const gift = z.strictObject({
  id: z.uuid().toLowerCase(),
  title: text(200).min(1),
  notes: text(2000).default(''),
  occasion: text(120).default(''),
  link: text(2048)
    .refine(
      (value) =>
        value === '' || (/^https?:\/\//i.test(value) && URL.canParse(value)),
    )
    .default(''),
  status: z.enum(['idea', 'bought', 'given']).default('idea'),
});

export const personGiftsInput = z.strictObject({
  personIdentity: z.uuid(),
  revision: z.int().min(0).max(2147483646),
  preferences: text(4000),
  gifts: z
    .array(gift)
    .max(500)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
    ),
});

export type PersonGiftsInput = z.infer<typeof personGiftsInput>;
