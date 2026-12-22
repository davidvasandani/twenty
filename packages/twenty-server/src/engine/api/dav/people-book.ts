import { isDefined } from 'twenty-shared/utils';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { In } from 'typeorm';
import { validate as isUuid } from 'uuid';

import { type DavMember } from 'src/engine/api/dav/dav-auth';
import { DavError } from 'src/engine/api/dav/dav-xml';
import {
  type CardPerson,
  type parseCard,
  cardIdentity,
} from 'src/engine/api/dav/vcard';
import { AuthException } from 'src/engine/core-modules/auth/auth.exception';
import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContextService } from 'src/engine/core-modules/user-workspace/services/user-workspace-auth-context.service';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/permissions/permissions.exception';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { type WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';

type CardFields = ReturnType<typeof parseCard> & { cardDavHref: string };

export type PeopleBook = {
  permissions: (personIds: string[]) => Promise<{
    canCreate: boolean;
    canUpdate: boolean;
    canRemove: boolean;
    editableIds: Set<string>;
  }>;
  list: () => Promise<CardPerson[]>;
  find: (file: string, lock: boolean) => Promise<CardPerson | undefined>;
  insert: (fields: CardFields) => Promise<void>;
  update: (id: string, fields: CardFields) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export type WithPeopleBook = <TResult>(
  member: DavMember,
  work: (book: PeopleBook) => Promise<TResult>,
) => Promise<TResult>;

const CARD_COLUMNS = [
  'nameFirstName',
  'nameLastName',
  'emailsPrimaryEmail',
  'emailsAdditionalEmails',
  'phonesPrimaryPhoneNumber',
  'phonesPrimaryPhoneCallingCode',
  'phonesPrimaryPhoneCountryCode',
  'phonesAdditionalPhones',
  'cardDavHref',
  'cardDavUid',
  'cardDavData',
];
const PERSON_COLUMNS = ['id', ...CARD_COLUMNS];

const transactionBook = (scope: WorkspaceTransactionScope): PeopleBook => {
  const people = scope.getRepository('person');
  const select = () => people.createQueryBuilder().select(PERSON_COLUMNS);

  const permittedIds = async (
    operationType: 'create' | 'update' | 'softDelete',
    personIds: string[],
  ) => {
    try {
      await people.validateWriteIsPermitted({
        operationType,
        columnsToReturn: ['id'],
        updatedColumns: operationType === 'softDelete' ? [] : CARD_COLUMNS,
      });

      if (operationType === 'create' || personIds.length === 0) {
        return new Set<string>();
      }

      // Write predicates replace read predicates. Only check already visible IDs.
      const query = people
        .createQueryBuilder()
        .select(['id'])
        .where({
          id: In(personIds),
        });

      await people.applyWriteRowLevelPermissions(
        query,
        operationType === 'update' ? 'update' : 'soft-delete',
      );
      const records = await query.getMany<{ id: string }>();

      return new Set(records.map(({ id }) => id));
    } catch (error) {
      if (
        error instanceof PermissionsException &&
        error.code === PermissionsExceptionCode.PERMISSION_DENIED
      ) {
        return undefined;
      }
      throw error;
    }
  };

  return {
    permissions: async (personIds) => {
      const editableIds = await permittedIds('update', personIds);
      const removableIds = await permittedIds('softDelete', personIds);

      return {
        canCreate: isDefined(await permittedIds('create', [])),
        canUpdate:
          isDefined(editableIds) &&
          (personIds.length === 0 || editableIds.size > 0),
        canRemove: removableIds?.size === personIds.length,
        editableIds: editableIds ?? new Set<string>(),
      };
    },
    list: () => select().orderBy('id', 'ASC').getMany<CardPerson>(),
    find: async (file, lock) => {
      const nativeId = file.slice('twenty-'.length, -4);
      const query = select().where(
        file.startsWith('twenty-') && isUuid(nativeId)
          ? { id: nativeId }
          : { cardDavHref: file },
      );

      if (lock) {
        query.forUpdate();
      }

      const person = await query.getOne<CardPerson>();

      return isDefined(person) && cardIdentity(person).file === file
        ? person
        : undefined;
    },
    insert: async (fields) => {
      await people.insert(fields);
    },
    update: async (id, fields) => {
      if ((await people.update(id, fields)).affected !== 1) {
        throw new DavError(403);
      }
    },
    remove: async (id) => {
      if ((await people.softDelete(id)).affected !== 1) {
        throw new DavError(403);
      }
    },
  };
};

export const createPeopleBook =
  (
    memberships: UserWorkspaceAuthContextService,
    orm: WorkspaceOrmManager,
  ): WithPeopleBook =>
  async (member, work) => {
    try {
      const context = await memberships.resolveWorkspaceMember(member);

      if (
        context.workspace.activationStatus !==
          WorkspaceActivationStatus.ACTIVE ||
        isDefined(context.workspace.deletedAt)
      ) {
        throw new DavError(403);
      }

      return await withWorkspaceAuthContext(context, () =>
        orm.executeTransactionInWorkspaceContext(async (scope) => {
          if (await scope.getRepository('person').isReadDisabled()) {
            throw new DavError(403);
          }
          return work(transactionBook(scope));
        }, context),
      );
    } catch (error) {
      if (error instanceof AuthException) {
        throw new DavError(401);
      }
      if (error instanceof PermissionsException) {
        throw new DavError(403);
      }
      if (
        error instanceof TwentyOrmException &&
        error.code === TwentyOrmExceptionCode.DUPLICATE_ENTRY_DETECTED
      ) {
        throw new DavError(409);
      }

      throw error;
    }
  };
