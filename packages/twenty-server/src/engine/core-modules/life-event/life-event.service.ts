import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { isDefined } from 'twenty-shared/utils';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { Any, ArrayContains } from 'typeorm';

import { getWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { LifeEventEntity } from 'src/engine/core-modules/life-event/life-event.entity';
import { type LifeEventInput } from 'src/engine/core-modules/life-event/life-event.input';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { InjectWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/inject-workspace-scoped-repository.decorator';
import { type WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';

type PersonName = {
  identity: string;
  id: string;
  nameFirstName: string | null;
  nameLastName: string | null;
};

const getMember = () => {
  const context = getWorkspaceAuthContext();

  if (
    context.type !== 'user' ||
    context.workspace.activationStatus !== WorkspaceActivationStatus.ACTIVE ||
    isDefined(context.workspace.deletedAt)
  ) {
    throw new ForbiddenException();
  }

  return {
    workspaceId: context.workspace.id,
    authorId: context.workspaceMemberId,
  };
};

@Injectable()
export class LifeEventService {
  constructor(
    @InjectWorkspaceScopedRepository(LifeEventEntity)
    private readonly events: WorkspaceScopedRepository<LifeEventEntity>,
    private readonly orm: WorkspaceOrmManager,
  ) {}

  async participants(ids: string[]) {
    getMember();
    return [...(await this.visiblePeople(ids)).values()];
  }

  private async visiblePeople(ids: string[]) {
    return this.orm.executeInWorkspaceContext(async () => {
      const people = this.orm.getRepository('person');

      if (await people.isReadDisabled()) {
        throw new ForbiddenException();
      }

      const records = await people
        .createQueryBuilder('person')
        .withStoredColumnsOnly()
        .select([])
        .addSelect('"person"."id"', 'id')
        .addSelect('"person"."nameFirstName"', 'nameFirstName')
        .addSelect('"person"."nameLastName"', 'nameLastName')
        // The internal generation is outside field metadata. Only the three Person fields have field permissions.
        .addSelect('_life_event_identity', 'identity')
        .where({ id: Any(ids) })
        .getRawMany<PersonName>();

      return new Map(
        records.map(({ id, identity, nameFirstName, nameLastName }) => [
          id,
          {
            id,
            identity,
            name: [nameFirstName, nameLastName].filter(Boolean).join(' '),
          },
        ]),
      );
    });
  }

  async history(personId: string) {
    const { workspaceId, authorId } = getMember();
    const rows = await this.events.find(workspaceId, {
      where: { personIds: ArrayContains([personId]) },
      order: { occurredOn: 'DESC', id: 'DESC' },
    });
    const people = await this.visiblePeople([
      ...new Set([personId, ...rows.flatMap((row) => row.personIds)]),
    ]);
    const person = people.get(personId);

    if (!isDefined(person)) {
      throw new NotFoundException();
    }

    const events = rows.flatMap((row) => {
      const participants = row.personIds
        .map((id) => {
          const person = people.get(id);

          return person?.identity === row.personIdentities[id]
            ? person
            : undefined;
        })
        .filter(isDefined);

      // Even the summary can disclose the identity of a hidden participant.
      if (participants.length !== row.personIds.length) {
        return [];
      }

      return [
        {
          id: row.id,
          revision: row.revision,
          type: row.type,
          occurredOn: row.occurredOn,
          summary: row.summary,
          participated: row.participated,
          inPerson: row.inPerson,
          isAuthor: row.authorId === authorId,
          participants,
        },
      ];
    });

    return { person, events };
  }

  private async requirePeople(...versions: LifeEventInput[]) {
    const visible = await this.visiblePeople([
      ...new Set(versions.flatMap(({ personIds }) => personIds)),
    ]);

    for (const { personIds, personIdentities } of versions) {
      if (
        personIds.some(
          (id) =>
            !visible.has(id) ||
            visible.get(id)?.identity !== personIdentities[id],
        )
      ) {
        throw new NotFoundException();
      }
    }
  }

  async create(input: LifeEventInput) {
    const { workspaceId, authorId } = getMember();

    await this.requirePeople(input);
    await this.events.insert(workspaceId, {
      ...input,
      authorId,
    });
  }

  async change(
    id: string,
    revision: number,
    replacement: LifeEventInput | null,
  ) {
    const { workspaceId, authorId } = getMember();
    const current = await this.events.findOneBy(workspaceId, { id, authorId });

    if (!isDefined(current)) {
      throw new NotFoundException();
    }

    if (current.revision !== revision) {
      throw new ConflictException();
    }

    await this.requirePeople(
      current,
      ...(isDefined(replacement) ? [replacement] : []),
    );

    const criteria = { id, authorId, revision };
    const result = isDefined(replacement)
      ? await this.events.update(workspaceId, criteria, {
          ...replacement,

          revision: revision + 1,
        })
      : await this.events.delete(workspaceId, criteria);

    if (result.affected !== 1) {
      throw new ConflictException();
    }
  }
}
