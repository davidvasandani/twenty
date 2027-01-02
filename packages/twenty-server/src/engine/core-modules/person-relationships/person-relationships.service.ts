import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { isDefined } from 'twenty-shared/utils';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { RELATIONSHIP_TABLE_NAME } from 'src/engine/core-modules/person-relationships/create-relationship-table';
import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import {
  normalizeRelationship,
  relativeTo,
  type Relationship,
  type RelationshipInput,
} from 'src/engine/core-modules/person-relationships/relationship';
import { resolveRelationshipPeople } from 'src/engine/core-modules/person-relationships/resolve-relationship-people';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';
import { isUniqueViolationError } from 'src/engine/workspace-query-executor/utils/is-unique-violation-error.util';

const requireWorkspace = (workspaceId: string) => {
  const context = getWorkspaceAuthContext();

  if (
    context.type !== 'user' ||
    context.workspace.id !== workspaceId ||
    context.workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE ||
    isDefined(context.workspace.deletedAt)
  ) {
    throw new ForbiddenException();
  }

  return escapeIdentifier(getWorkspaceSchemaName(context.workspace.id));
};

@Injectable()
export class PersonRelationshipsService {
  constructor(private readonly orm: WorkspaceOrmManager) {}

  candidates(workspaceId: string, personId: string, ids: string[]) {
    requireWorkspace(workspaceId);

    return this.orm.executeTransactionInWorkspaceContext(
      async (transaction) => {
        const people = await resolveRelationshipPeople(transaction, [
          personId,
          ...ids,
        ]);

        if (!people.get(personId)?.canEdit) {
          return [];
        }

        return [...people.values()].filter(
          (person) => person.id !== personId && person.canEdit,
        );
      },
    );
  }

  list(workspaceId: string, personId: string) {
    const schema = requireWorkspace(workspaceId);

    return this.orm.executeTransactionInWorkspaceContext(
      async (transaction) => {
        // Keep a cascading delete followed by ID reuse from reassigning a fetched link.
        const rows = (await transaction.executeRawQuery(
          `SELECT * FROM ${schema}.${escapeIdentifier(RELATIONSHIP_TABLE_NAME)}
         WHERE "firstId" = $1 OR "secondId" = $1 ORDER BY id FOR SHARE`,
          [personId],
        )) as Relationship[];
        const links = rows.map((row) => ({
          id: row.id,
          revision: row.revision,
          ...relativeTo(personId, row),
        }));
        const people = await resolveRelationshipPeople(transaction, [
          personId,
          ...links.map(({ otherId }) => otherId),
        ]);
        const person = people.get(personId);

        if (!isDefined(person)) {
          throw new NotFoundException();
        }

        return {
          person,
          relationships: links.flatMap(({ otherId, ...link }) => {
            const other = people.get(otherId);

            return isDefined(other) ? [{ ...link, other }] : [];
          }),
        };
      },
    );
  }

  async change(
    workspaceId: string,
    personId: string,
    input: RelationshipInput | null,
    target?: { id: string; revision: number },
  ) {
    const schema = requireWorkspace(workspaceId);
    const table = `${schema}.${escapeIdentifier(RELATIONSHIP_TABLE_NAME)}`;

    if (input?.otherId === personId) {
      throw new BadRequestException();
    }

    try {
      await this.orm.executeTransactionInWorkspaceContext(
        async (transaction) => {
          const { executeRawQuery } = transaction;
          const ids = new Set([personId]);
          let currentRevision: number | undefined;

          if (isDefined(target)) {
            const [current] = (await executeRawQuery(
              `SELECT * FROM ${table} WHERE id = $1 AND ("firstId" = $2 OR "secondId" = $2)`,
              [target.id, personId],
            )) as Relationship[];

            if (!isDefined(current)) {
              throw new NotFoundException();
            }
            currentRevision = current.revision;
            ids.add(relativeTo(personId, current).otherId);
          }
          if (isDefined(input)) {
            ids.add(input.otherId);
          }

          // Hold the endpoints through the write, including any Person being replaced.
          await executeRawQuery(
            `SELECT id FROM ${schema}."person" WHERE id = ANY($1::uuid[]) ORDER BY id FOR SHARE`,
            [[...ids]],
          );
          const people = await resolveRelationshipPeople(transaction, [...ids]);

          if ([...ids].some((id) => !people.has(id))) {
            throw new NotFoundException();
          }
          if ([...ids].some((id) => !people.get(id)?.canEdit)) {
            throw new ForbiddenException();
          }
          if (
            isDefined(input) &&
            (people.get(personId)?.identity !== input.personIdentity ||
              people.get(input.otherId)?.identity !== input.otherIdentity)
          ) {
            throw new ConflictException();
          }

          if (target?.revision !== currentRevision) {
            throw new ConflictException();
          }

          const values: string[] = [];
          let sql: string;

          if (isDefined(input)) {
            const { firstId, secondId, type } = normalizeRelationship(
              personId,
              input,
            );

            if (!isDefined(target)) {
              await executeRawQuery(
                `INSERT INTO ${table} ("firstId", "secondId", type) VALUES ($1,$2,$3)`,
                [firstId, secondId, type],
              );
              return;
            }

            sql = `UPDATE ${table} SET "firstId" = $3, "secondId" = $4, type = $5, revision = revision + 1`;
            values.push(firstId, secondId, type);
          } else {
            sql = `DELETE FROM ${table}`;
          }

          if (!isDefined(target)) {
            throw new BadRequestException();
          }
          const changed = await executeRawQuery(
            `${sql} WHERE id = $1 AND revision = $2 RETURNING id`,
            [target.id, target.revision, ...values],
          );

          if (changed.length !== 1) {
            throw new ConflictException();
          }
        },
      );
    } catch (error) {
      if (isUniqueViolationError(error)) {
        throw new ConflictException();
      }
      throw error;
    }
  }
}
