import { z } from 'zod';

export const relationshipInput = z.strictObject({
  personIdentity: z.uuid(),
  otherId: z.uuid().toLowerCase(),
  otherIdentity: z.uuid(),
  role: z.enum([
    'parent',
    'child',
    'godparent',
    'godchild',
    'partner',
    'sibling',
  ]),
});

export type RelationshipInput = z.infer<typeof relationshipInput>;

export type Relationship = {
  id: string;
  firstId: string;
  secondId: string;
  type: 'parent' | 'godparent' | 'partner' | 'sibling';
  revision: number;
};

export const normalizeRelationship = (
  personId: string,
  { otherId, role }: Pick<RelationshipInput, 'otherId' | 'role'>,
): Omit<Relationship, 'id' | 'revision'> => {
  const otherFirst =
    role === 'parent' ||
    role === 'godparent' ||
    ((role === 'partner' || role === 'sibling') && otherId < personId);

  return {
    firstId: otherFirst ? otherId : personId,
    secondId: otherFirst ? personId : otherId,
    type:
      role === 'child' ? 'parent' : role === 'godchild' ? 'godparent' : role,
  };
};

export const relativeTo = (personId: string, row: Relationship) => {
  if (row.secondId === personId) {
    return { otherId: row.firstId, role: row.type };
  }

  return {
    otherId: row.secondId,
    role:
      row.type === 'parent'
        ? 'child'
        : row.type === 'godparent'
          ? 'godchild'
          : row.type,
  };
};
