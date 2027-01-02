import { msg } from '@lingui/core/macro';

import {
  CommonQueryRunnerException,
  CommonQueryRunnerExceptionCode,
} from 'src/engine/api/common/common-query-runners/errors/common-query-runner.exception';
import { RELATIONSHIP_TABLE_NAME } from 'src/engine/core-modules/person-relationships/create-relationship-table';
import {
  normalizeRelationship,
  type Relationship,
} from 'src/engine/core-modules/person-relationships/relationship';
import { resolveRelationshipPeople } from 'src/engine/core-modules/person-relationships/resolve-relationship-people';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

export const mergePersonRelationships = async (
  transaction: WorkspaceTransactionScope,
  survivor: string,
  discarded: string[],
) => {
  const schema = escapeIdentifier(
    getWorkspaceSchemaName(transaction.workspaceId),
  );
  const table = `${schema}.${escapeIdentifier(RELATIONSHIP_TABLE_NAME)}`;
  const { executeRawQuery } = transaction;

  // Block new links to the discarded People until their cascading delete.
  await executeRawQuery(
    `SELECT id FROM ${schema}."person" WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
    [[survivor, ...discarded]],
  );
  const rows = (await executeRawQuery(
    `SELECT "firstId","secondId",type FROM ${table}
     WHERE "firstId" = ANY($1::uuid[]) OR "secondId" = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
    [discarded],
  )) as Pick<Relationship, 'firstId' | 'secondId' | 'type'>[];

  if (!rows.length) {
    return;
  }

  const ids = [
    ...new Set([
      survivor,
      ...rows.flatMap((row) => [row.firstId, row.secondId]),
    ]),
  ];
  await executeRawQuery(
    `SELECT id FROM ${schema}."person" WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE`,
    [ids],
  );
  const people = await resolveRelationshipPeople(transaction, ids);

  if (ids.some((id) => !people.get(id)?.canEdit)) {
    throw new CommonQueryRunnerException(
      'Unable to merge records with current permissions',
      CommonQueryRunnerExceptionCode.INVALID_QUERY_INPUT,
      { userFriendlyMessage: msg`Your role cannot merge these records.` },
    );
  }

  const discardedIds = new Set(discarded.map((id) => id.toLowerCase()));
  const replace = (id: string) => (discardedIds.has(id) ? survivor : id);
  const links = rows.flatMap((row) => {
    const first = replace(row.firstId);
    const second = replace(row.secondId);

    return first === second
      ? []
      : [normalizeRelationship(second, { otherId: first, role: row.type })];
  });

  // Source rows cascade on deletion. Keep an existing survivor link and its revision.
  await executeRawQuery(
    `INSERT INTO ${table} ("firstId","secondId",type)
     SELECT * FROM unnest($1::uuid[], $2::uuid[], $3::text[])
     ON CONFLICT ("firstId","secondId",type) DO NOTHING`,
    [
      links.map((link) => link.firstId),
      links.map((link) => link.secondId),
      links.map((link) => link.type),
    ],
  );
};
