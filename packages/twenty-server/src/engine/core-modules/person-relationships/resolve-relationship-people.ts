import { ForbiddenException } from '@nestjs/common';

import { Any } from 'typeorm';
import { PermissionsException } from 'src/engine/permissions/permissions.exception';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';

type PersonRow = {
  id: string;
  identity: string;
  nameFirstName: string | null;
  nameLastName: string | null;
};

export const resolveRelationshipPeople = async (
  transaction: WorkspaceTransactionScope,
  ids: string[],
) => {
  const repository = transaction.getRepository('person');

  if (await repository.isReadDisabled()) {
    throw new ForbiddenException();
  }

  // Each builder applies just one row predicate per alias.
  const query = () =>
    repository
      .createQueryBuilder('person')
      .withStoredColumnsOnly()
      .select([])
      .addSelect('"person"."id"', 'id')
      .addSelect('_life_event_identity', 'identity')
      .where({ id: Any(ids) });

  const visible = await query()
    .addSelect('"person"."nameFirstName"', 'nameFirstName')
    .addSelect('"person"."nameLastName"', 'nameLastName')
    .getRawMany<PersonRow>();
  const editable = new Map<string, string>();

  try {
    const writable = query();

    await repository.applyWriteRowLevelPermissions(writable, 'update');
    for (const row of await writable.getRawMany<
      Pick<PersonRow, 'id' | 'identity'>
    >()) {
      editable.set(row.id, row.identity);
    }
  } catch (error) {
    if (!(error instanceof PermissionsException)) {
      throw error;
    }
  }

  return new Map(
    visible.map(({ id, identity, nameFirstName, nameLastName }) => [
      id,
      {
        id,
        identity,
        name: [nameFirstName, nameLastName].filter(Boolean).join(' '),
        canEdit: editable.get(id) === identity,
      },
    ]),
  );
};
