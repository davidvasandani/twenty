import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type LifeEventEntity } from 'src/engine/core-modules/life-event/life-event.entity';
import {
  lifeEventInput,
  type LifeEventInput,
} from 'src/engine/core-modules/life-event/life-event.input';
import { LifeEventService } from 'src/engine/core-modules/life-event/life-event.service';
import { buildQueryBuilder } from 'src/engine/twenty-orm/query-builder/__tests__/workspace-select-query-builder-test-shapes.util';
import { type WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { type WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';

jest.mock('src/engine/twenty-orm/workspace-orm.manager', () => ({
  WorkspaceOrmManager: class {},
}));

const ALEX = '6ad8b639-fd37-4b52-ae5c-c114cfa43671';
const SAM = '3702bfe1-8b8f-49de-84b3-12b703a389e0';
const ORIGINAL = '00000000-0000-0000-0000-000000000000';
const INPUT: LifeEventInput = {
  type: 'dinner',
  occurredOn: '2026-12-04',
  summary: 'Dinner by the river',
  personIds: [ALEX, SAM],
  personIdentities: { [ALEX]: ORIGINAL, [SAM]: ORIGINAL },
  participated: true,
  inPerson: true,
};

const asMember = <TResult>(
  work: () => Promise<TResult>,
  member = 'owner',
  workspace = 'one',
) =>
  withWorkspaceAuthContext(
    {
      type: 'user',
      workspaceMemberId: member,
      workspace: {
        id: workspace,
        activationStatus: WorkspaceActivationStatus.ACTIVE,
      },
    } as UserWorkspaceAuthContext,
    work,
  );

const setup = () => {
  const row = {
    ...INPUT,
    id: 'event',
    authorId: 'owner',
    revision: 1,
  };
  const events = {
    find: jest.fn().mockResolvedValue([row]),
    findOneBy: jest.fn().mockResolvedValue(row),
    insert: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const people = {
    isReadDisabled: jest.fn().mockResolvedValue(false),
    createQueryBuilder: jest.fn().mockReturnThis(),
    withStoredColumnsOnly: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getRawMany: jest.fn().mockResolvedValue([
      { id: ALEX, identity: ORIGINAL, nameFirstName: 'Alex' },
      { id: SAM, identity: ORIGINAL, nameFirstName: 'Sam' },
    ]),
  };
  const orm = {
    executeInWorkspaceContext: (work: () => Promise<unknown>) => work(),
    getRepository: () => people,
  };

  return {
    service: new LifeEventService(
      events as unknown as WorkspaceScopedRepository<LifeEventEntity>,
      orm as unknown as WorkspaceOrmManager,
    ),
    events,
    people,
  };
};

describe('Life events', () => {
  it.each([
    { occurredOn: '2026-02-29' },
    { occurredOn: '2026-02-01T12:00:00Z' },
    { summary: '  ' },
    { personIds: [] },
    { personIdentities: {} },
    { personIdentities: { [ALEX]: ORIGINAL, [SAM]: 'not a UUID' } },
    { personIds: [ALEX, ALEX.toUpperCase()] },
    { personIds: ['invalid'] },
    { type: 'unknown' },
    { participated: 'yes' },
    { workspaceId: 'other' },
    { authorId: 'other' },
  ])('rejects invalid fields %j', (changes) => {
    expect(lifeEventInput.safeParse({ ...INPUT, ...changes }).success).toBe(
      false,
    );
  });

  it('keeps internal identities out of the list of fields checked for read permission', async () => {
    const { service, people } = setup();
    const { queryBuilder } = buildQueryBuilder();
    people.createQueryBuilder.mockReturnValue(queryBuilder);

    await asMember(() => service.participants([ALEX]));
    expect(queryBuilder.getSelectedColumnNames()).toEqual([
      'id',
      'nameFirstName',
      'nameLastName',
    ]);
  });

  it('stores one shared event and orders each history by occurrence', async () => {
    const { service, events } = setup();

    expect(lifeEventInput.parse(INPUT)).toEqual(INPUT);
    expect(await asMember(() => service.participants([ALEX, SAM]))).toEqual([
      { id: ALEX, identity: ORIGINAL, name: 'Alex' },
      { id: SAM, identity: ORIGINAL, name: 'Sam' },
    ]);
    await asMember(() => service.create(INPUT));
    expect(events.insert).toHaveBeenCalledTimes(1);
    expect(events.insert).toHaveBeenCalledWith('one', {
      ...INPUT,
      authorId: 'owner',
    });

    const first = await asMember(() => service.history(ALEX));
    const second = await asMember(() => service.history(SAM));

    expect(first.events).toEqual(second.events);
    expect(first.events[0]).toMatchObject({
      id: 'event',
      isAuthor: true,
      participants: [{ id: ALEX }, { id: SAM }],
    });
    expect(events.find).toHaveBeenLastCalledWith('one', {
      where: { personIds: expect.objectContaining({ value: [SAM] }) },
      order: { occurredOn: 'DESC', id: 'DESC' },
    });
  });

  it('uses the current workspace and limits changes to the logger', async () => {
    const { service, events } = setup();
    const history = await asMember(() => service.history(ALEX), 'reader');

    expect(history.events[0].isAuthor).toBe(false);
    events.findOneBy.mockResolvedValue(null);
    await expect(
      asMember(() => service.change('event', 1, null), 'reader', 'two'),
    ).rejects.toThrow(NotFoundException);
    expect(events.findOneBy).toHaveBeenCalledWith('two', {
      authorId: 'reader',
      id: 'event',
    });
    expect(events.delete).not.toHaveBeenCalled();
  });

  it('hides the whole event on revocation and checks removed as well as added participants', async () => {
    const { service, events, people } = setup();

    people.getRawMany.mockResolvedValue([
      { id: ALEX, identity: ORIGINAL, nameFirstName: 'Alex' },
    ]);
    expect((await asMember(() => service.history(ALEX))).events).toEqual([]);
    await expect(asMember(() => service.history(SAM))).rejects.toThrow(
      NotFoundException,
    );
    await expect(asMember(() => service.create(INPUT))).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      asMember(() =>
        service.change('event', 1, { ...INPUT, personIds: [ALEX] }),
      ),
    ).rejects.toThrow(NotFoundException);
    await expect(
      asMember(() => service.change('event', 1, null)),
    ).rejects.toThrow(NotFoundException);
    expect(events.update).not.toHaveBeenCalled();
    expect(events.delete).not.toHaveBeenCalled();
    expect(events.insert).not.toHaveBeenCalled();
    people.isReadDisabled.mockResolvedValue(true);
    await expect(asMember(() => service.history(ALEX))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('does not expose an old event to a replacement Person with the same ID', async () => {
    const { service, people, events } = setup();

    people.getRawMany.mockResolvedValue([
      { id: ALEX, identity: ORIGINAL },
      { id: SAM, identity: '80aa3813-f61d-4f74-a86a-324087a93dd4' },
    ]);
    expect((await asMember(() => service.history(SAM))).events).toEqual([]);
    await expect(asMember(() => service.create(INPUT))).rejects.toThrow(
      NotFoundException,
    );
    expect(events.insert).not.toHaveBeenCalled();
    await expect(
      asMember(() => service.change('event', 1, INPUT)),
    ).rejects.toThrow(NotFoundException);
    events.findOneBy.mockResolvedValueOnce({
      ...INPUT,
      personIds: [ALEX],
      personIdentities: { [ALEX]: ORIGINAL },
      revision: 1,
    });
    await expect(
      asMember(() => service.change('event', 1, INPUT)),
    ).rejects.toThrow(NotFoundException);
    expect(events.update).not.toHaveBeenCalled();
  });

  it('does not authorize a future revision against the current participants', async () => {
    const { service, events } = setup();

    await expect(
      asMember(() => service.change('event', 2, null)),
    ).rejects.toThrow(ConflictException);
    expect(events.delete).not.toHaveBeenCalled();
  });

  it('replaces the shared row and rejects stale changes and deletes', async () => {
    const { service, events } = setup();
    const update = {
      ...INPUT,
      personIds: [SAM],
      personIdentities: { [SAM]: ORIGINAL },
      participated: false,
    };

    await asMember(() => service.change('event', 1, update));
    const criteria = { id: 'event', authorId: 'owner', revision: 1 };

    expect(events.update).toHaveBeenCalledWith('one', criteria, {
      ...update,
      revision: 2,
    });
    events.update.mockResolvedValue({ affected: 0 });
    events.delete.mockResolvedValueOnce({ affected: 0 });
    await expect(
      asMember(() => service.change('event', 1, INPUT)),
    ).rejects.toThrow(ConflictException);
    await expect(
      asMember(() => service.change('event', 1, null)),
    ).rejects.toThrow(ConflictException);
    events.findOneBy.mockResolvedValue({
      ...update,
      revision: 2,
    });
    await asMember(() => service.change('event', 2, null));
    expect(events.delete).toHaveBeenLastCalledWith('one', {
      ...criteria,
      revision: 2,
    });
  });
});
