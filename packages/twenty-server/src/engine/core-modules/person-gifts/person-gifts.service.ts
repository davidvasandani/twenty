import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { isDefined } from 'twenty-shared/utils';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { PersonGiftsEntity } from 'src/engine/core-modules/person-gifts/person-gifts.entity';
import { type PersonGiftsInput } from 'src/engine/core-modules/person-gifts/person-gifts.input';
import { PermissionsException } from 'src/engine/permissions/permissions.exception';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { type WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';
import { isUniqueViolationError } from 'src/engine/workspace-query-executor/utils/is-unique-violation-error.util';

@Injectable()
export class PersonGiftsService {
  constructor(
    @InjectWorkspaceScopedRepository(PersonGiftsEntity)
    private readonly lists: WorkspaceScopedRepository<PersonGiftsEntity>,
    private readonly orm: WorkspaceOrmManager,
  ) {}

  private async access(workspaceId: string, personId: string) {
    const context = getWorkspaceAuthContext();

    if (
      context.type !== 'user' ||
      context.workspace.id !== workspaceId ||
      context.workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE ||
      isDefined(context.workspace.deletedAt)
    ) {
      throw new ForbiddenException();
    }

    return this.orm.executeInWorkspaceContext(async () => {
      const people = this.orm.getRepository('person');

      if (await people.isReadDisabled()) {
        throw new ForbiddenException();
      }

      // Write predicates replace read predicates, so each needs a fresh query.
      const query = () =>
        people
          .createQueryBuilder('person')
          .withStoredColumnsOnly()
          .select([])
          .addSelect('_life_event_identity', 'identity')
          .where({ id: personId });

      const person = await query().getRawOne<{ identity: string }>();

      if (!isDefined(person?.identity)) {
        throw new NotFoundException();
      }

      const personIdentity = person.identity;
      const writable = query();

      try {
        await people.applyWriteRowLevelPermissions(writable, 'update');
        const row = await writable.getRawOne<{ identity: string }>();

        return { personIdentity, canEdit: row?.identity === personIdentity };
      } catch (error) {
        if (error instanceof PermissionsException) {
          return { personIdentity, canEdit: false };
        }
        throw error;
      }
    });
  }

  async get(workspaceId: string, personId: string) {
    const { personIdentity, canEdit } = await this.access(
      workspaceId,
      personId,
    );
    const list = await this.lists.findOneBy(workspaceId, {
      personId,
      personIdentity,
    });

    return {
      personIdentity,
      canEdit,
      revision: list?.revision ?? 0,
      preferences: list?.preferences ?? '',
      gifts: list?.gifts ?? [],
    };
  }

  async save(workspaceId: string, personId: string, input: PersonGiftsInput) {
    const { personIdentity, canEdit } = await this.access(
      workspaceId,
      personId,
    );

    if (!canEdit) {
      throw new ForbiddenException();
    }
    if (input.personIdentity !== personIdentity) {
      throw new ConflictException();
    }

    const { preferences, gifts, revision } = input;
    const changes = { preferences, gifts, revision: revision + 1 };

    if (revision === 0) {
      try {
        await this.lists.insert(workspaceId, {
          personId,
          personIdentity,
          ...changes,
        });
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new ConflictException();
        }
        throw error;
      }
      return;
    }

    const result = await this.lists.update(
      workspaceId,
      { personId, personIdentity, revision },
      changes,
    );

    if (result.affected !== 1) {
      throw new ConflictException();
    }
  }
}
