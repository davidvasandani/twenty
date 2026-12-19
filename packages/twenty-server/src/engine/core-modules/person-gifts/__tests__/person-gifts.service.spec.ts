import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { WorkspaceActivationStatus } from 'twenty-shared/workspace';
import { QueryFailedError } from 'typeorm';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type PersonGiftsEntity } from 'src/engine/core-modules/person-gifts/person-gifts.entity';
import { personGiftsInput } from 'src/engine/core-modules/person-gifts/person-gifts.input';
import { PersonGiftsService } from 'src/engine/core-modules/person-gifts/person-gifts.service';
import {
  PermissionsException,
  PermissionsExceptionCode,
} from 'src/engine/permissions/permissions.exception';
import { buildQueryBuilder } from 'src/engine/twenty-orm/query-builder/__tests__/workspace-select-query-builder-test-shapes.util';
import { type WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';
import { type WorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/workspace-scoped-repository';

jest.mock('src/engine/twenty-orm/workspace-orm.manager', () => ({
  WorkspaceOrmManager: class {},
}));

const IDENTITY = '00000000-0000-0000-0000-000000000000';
const GIFT = { id: '6ad8b639-fd37-4b52-ae5c-c114cfa43671', title: 'Book' };
const INPUT = personGiftsInput.parse({
  personIdentity: IDENTITY,
  revision: 0,
  preferences: 'Small',
  gifts: [GIFT],
});

const asMember = <TResult>(work: () => Promise<TResult>) =>
  withWorkspaceAuthContext(
    {
      type: 'user',
      workspaceMemberId: 'member',
      workspace: {
        id: 'home',
        activationStatus: WorkspaceActivationStatus.ACTIVE,
      },
    } as UserWorkspaceAuthContext,
    work,
  );

const setup = () => {
  const lists = {
    findOneBy: jest.fn(),
    insert: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const visiblePerson = () =>
    buildQueryBuilder({ rows: [{ identity: IDENTITY }] }).queryBuilder;
  const people = {
    isReadDisabled: jest.fn().mockResolvedValue(false),
    applyWriteRowLevelPermissions: jest.fn(),
    createQueryBuilder: jest.fn(visiblePerson),
  };
  const orm = {
    executeInWorkspaceContext: (work: () => Promise<unknown>) => work(),
    getRepository: () => people,
  };
  const service = new PersonGiftsService(
    lists as unknown as WorkspaceScopedRepository<PersonGiftsEntity>,
    orm as unknown as WorkspaceOrmManager,
  );

  return { service, lists, people, visiblePerson };
};

describe('Person gifts', () => {
  it.each([
    { gifts: [{ ...GIFT, title: ' ' }] },
    { gifts: [{ ...GIFT, link: 'javascript:alert(1)' }] },
    { gifts: [{ ...GIFT, link: 'https://' }] },
    { gifts: [{ ...GIFT, status: 'unknown' }] },
    { gifts: [GIFT, { ...GIFT, id: GIFT.id.toUpperCase() }] },
    { preferences: 'a'.repeat(4001) },
    { canEdit: true },
    { workspaceId: 'other' },
    { revision: -1 },
  ])('rejects invalid lists %#', (fields) => {
    expect(personGiftsInput.safeParse({ ...INPUT, ...fields }).success).toBe(
      false,
    );
  });

  it('starts empty for an existing Person and saves a title-only idea', async () => {
    const { lists, service, people } = setup();

    expect(await asMember(() => service.get('home', 'alex'))).toEqual({
      personIdentity: IDENTITY,
      canEdit: true,
      revision: 0,
      preferences: '',
      gifts: [],
    });
    expect(lists.findOneBy).toHaveBeenCalledWith('home', {
      personId: 'alex',
      personIdentity: IDENTITY,
    });
    await asMember(() => service.save('home', 'alex', INPUT));
    expect(people.applyWriteRowLevelPermissions).toHaveBeenCalledWith(
      expect.anything(),
      'update',
    );
    expect(lists.insert).toHaveBeenCalledWith('home', {
      ...INPUT,
      personId: 'alex',
      revision: 1,
      gifts: [{ ...GIFT, notes: '', link: '', occasion: '', status: 'idea' }],
    });
  });

  it('scopes changes to the exact Person, generation and revision', async () => {
    const { service, lists } = setup();
    const changes = { ...INPUT, revision: 1, preferences: '' };

    await asMember(() => service.save('home', 'alex', changes));
    expect(lists.update).toHaveBeenCalledWith(
      'home',
      { personId: 'alex', personIdentity: IDENTITY, revision: 1 },
      { revision: 2, preferences: '', gifts: INPUT.gifts },
    );
    lists.update.mockResolvedValue({ affected: 0 });
    await expect(
      asMember(() => service.save('home', 'alex', changes)),
    ).rejects.toThrow(ConflictException);
    lists.insert.mockRejectedValue(
      new QueryFailedError(
        'insert',
        [],
        Object.assign(new Error(), { code: '23505' }),
      ),
    );
    await expect(
      asMember(() => service.save('home', 'alex', INPUT)),
    ).rejects.toThrow(ConflictException);
  });

  it('never looks up a list for another workspace or hidden Person', async () => {
    const { service, people, lists } = setup();

    await expect(asMember(() => service.get('other', 'alex'))).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      asMember(() => service.save('other', 'alex', INPUT)),
    ).rejects.toThrow(ForbiddenException);
    people.isReadDisabled.mockResolvedValueOnce(true);
    await expect(asMember(() => service.get('home', 'alex'))).rejects.toThrow(
      ForbiddenException,
    );
    people.createQueryBuilder.mockImplementation(
      () => buildQueryBuilder().queryBuilder,
    );
    await expect(asMember(() => service.get('home', 'alex'))).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      asMember(() => service.save('home', 'alex', INPUT)),
    ).rejects.toThrow(NotFoundException);
    expect(lists.findOneBy).not.toHaveBeenCalled();
    expect(lists.insert).not.toHaveBeenCalled();
  });

  it('supports read-only access and rechecks row permissions before saving', async () => {
    const { service, lists, people, visiblePerson } = setup();

    lists.findOneBy.mockResolvedValue({ ...INPUT, revision: 2 });
    people.applyWriteRowLevelPermissions.mockRejectedValueOnce(
      new PermissionsException(
        'Denied',
        PermissionsExceptionCode.PERMISSION_DENIED,
      ),
    );
    expect(await asMember(() => service.get('home', 'alex'))).toMatchObject({
      canEdit: false,
      revision: 2,
      gifts: INPUT.gifts,
    });
    people.createQueryBuilder
      .mockImplementationOnce(visiblePerson)
      .mockReturnValueOnce(buildQueryBuilder().queryBuilder);
    await expect(
      asMember(() => service.save('home', 'alex', INPUT)),
    ).rejects.toThrow(ForbiddenException);
    expect(lists.insert).not.toHaveBeenCalled();
  });

  it('rejects a draft after reuse of a Person ID', async () => {
    const { service, lists } = setup();

    await expect(
      asMember(() =>
        service.save('home', 'alex', {
          ...INPUT,
          personIdentity: GIFT.id,
        }),
      ),
    ).rejects.toThrow(ConflictException);
    expect(lists.insert).not.toHaveBeenCalled();
  });
});
