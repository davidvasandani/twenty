import { HttpExceptionHandlerService } from 'src/engine/core-modules/exception-handler/http-exception-handler.service';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { type NextFunction, type Request, type Response } from 'express';
import supertest from 'supertest';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

import { withWorkspaceAuthContext } from 'src/engine/core-modules/auth/storage/workspace-auth-context.storage';
import { type UserWorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { mergePersonRelationships } from 'src/engine/core-modules/person-relationships/merge-person-relationships';
import { type WorkspaceTransactionScope } from 'src/engine/twenty-orm/types/workspace-transaction-scope.type';
import { PersonRelationshipsController } from 'src/engine/core-modules/person-relationships/person-relationships.controller';
import { PersonRelationshipsService } from 'src/engine/core-modules/person-relationships/person-relationships.service';
import {
  normalizeRelationship,
  relativeTo,
  type RelationshipInput,
} from 'src/engine/core-modules/person-relationships/relationship';
import {
  TwentyOrmException,
  TwentyOrmExceptionCode,
} from 'src/engine/twenty-orm/exceptions/twenty-orm.exception';
import { buildQueryBuilder } from 'src/engine/twenty-orm/query-builder/__tests__/workspace-select-query-builder-test-shapes.util';
import { WorkspaceOrmManager } from 'src/engine/twenty-orm/workspace-orm.manager';

jest.mock('src/engine/twenty-orm/workspace-orm.manager', () => ({
  WorkspaceOrmManager: class {},
}));
jest.mock('src/engine/guards/jwt-auth.guard', () => ({
  JwtAuthGuard: { canActivate: () => true },
}));
jest.mock('src/engine/guards/access-policy.guard', () => ({
  AccessPolicyGuard: () => ({ canActivate: () => true }),
}));
jest.mock('src/engine/guards/custom-permission.guard', () => ({
  CustomPermissionGuard: { canActivate: () => true },
}));

jest.mock(
  'src/engine/core-modules/exception-handler/http-exception-handler.service',
  () => ({ HttpExceptionHandlerService: class {} }),
);
const WORKSPACE = '94c8ae8f-fb70-4d15-bf85-4803957323d8';
const ALEX = '6ad8b639-fd37-4b52-ae5c-c114cfa43671';
const SAM = '3702bfe1-8b8f-49de-84b3-12b703a389e0';
const BEA = '52b93692-6c93-4744-bccd-78a1e0929105';
const IDENTITY = '00000000-0000-0000-0000-000000000000';
const LINK = {
  id: '03d9140f-bdd2-47bf-8c09-7a47a71a5436',
  revision: 1,
  firstId: SAM,
  secondId: ALEX,
  type: 'parent',
};
const INPUT = {
  personIdentity: IDENTITY,
  otherId: SAM,
  otherIdentity: IDENTITY,
  role: 'parent',
} as const;
const BASE = `/rest/person-relationships/${WORKSPACE}`;
const PATH = `${BASE}/${ALEX}`;
const TARGET = `${PATH}/${LINK.id}?revision=1`;

it.each<[RelationshipInput['role'], RelationshipInput['role']]>([
  ['parent', 'child'],
  ['godparent', 'godchild'],
  ['partner', 'partner'],
  ['sibling', 'sibling'],
])('stores %s and %s once in either direction', (role, inverse) => {
  const normalized = normalizeRelationship(ALEX, { ...INPUT, role });
  expect(normalized).toEqual(
    normalizeRelationship(SAM, { ...INPUT, otherId: ALEX, role: inverse }),
  );
  const row = { ...LINK, ...normalized };
  expect(relativeTo(ALEX, row)).toEqual({ otherId: SAM, role });
  expect(relativeTo(SAM, row)).toEqual({ otherId: ALEX, role: inverse });
});

describe('Person relationship HTTP operations', () => {
  let app: INestApplication;
  const executeRawQuery = jest.fn();
  const repository = {
    isReadDisabled: jest.fn(),
    createQueryBuilder: jest.fn(),
    applyWriteRowLevelPermissions: jest.fn(),
  };
  const request = () => supertest(app.getHttpServer());
  const grant = (read: string[], update = read) => {
    const builder = (ids: string[]) =>
      buildQueryBuilder({
        rows: ids.map((id) => ({
          id,
          identity: IDENTITY,
          nameFirstName: id === SAM ? 'Sam' : 'Alex',
        })),
      }).queryBuilder;
    repository.createQueryBuilder
      .mockReturnValueOnce(builder(read))
      .mockReturnValueOnce(builder(update));
  };

  beforeAll(async () => {
    jest.useRealTimers();
    const module = await Test.createTestingModule({
      controllers: [PersonRelationshipsController],
      providers: [
        { provide: HttpExceptionHandlerService, useValue: {} },
        PersonRelationshipsService,
        {
          provide: WorkspaceOrmManager,
          useValue: {
            executeTransactionInWorkspaceContext: (
              work: (scope: unknown) => Promise<unknown>,
            ) => work({ executeRawQuery, getRepository: () => repository }),
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((_request: Request, _response: Response, next: NextFunction) =>
      withWorkspaceAuthContext(
        {
          type: 'user',
          workspace: {
            id: WORKSPACE,
            activationStatus: WorkspaceActivationStatus.ACTIVE,
          },
        } as UserWorkspaceAuthContext,
        next,
      ),
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    jest.useFakeTimers();
  });
  beforeEach(() => {
    executeRawQuery.mockReset().mockResolvedValue([LINK]);
    repository.createQueryBuilder.mockReset();
  });

  it('moves authorized links on merge, preserving direction and dropping self-links', async () => {
    grant([ALEX, SAM, BEA]);
    const transaction = {
      workspaceId: WORKSPACE,
      executeRawQuery,
      getRepository: () => repository,
    } as unknown as WorkspaceTransactionScope;
    executeRawQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        LINK,
        { ...LINK, secondId: BEA },
        { ...LINK, type: 'sibling' },
      ]);
    await mergePersonRelationships(transaction, BEA, [SAM.toUpperCase()]);
    expect(executeRawQuery).toHaveBeenLastCalledWith(
      expect.stringContaining('ON CONFLICT'),
      [
        [BEA, BEA],
        [ALEX, ALEX],
        ['parent', 'sibling'],
      ],
    );
  });

  it('blocks merging if a relationship endpoint is inaccessible', async () => {
    grant([SAM, BEA]);
    const transaction = {
      workspaceId: WORKSPACE,
      executeRawQuery,
      getRepository: () => repository,
    } as unknown as WorkspaceTransactionScope;
    await expect(
      mergePersonRelationships(transaction, BEA, [SAM]),
    ).rejects.toThrow('Unable to merge');
    expect(executeRawQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT'),
      expect.anything(),
    );
  });

  it('only offers other people who can be read and updated', async () => {
    grant([ALEX, SAM, BEA], [ALEX, BEA]);
    const result = await request()
      .post(`${PATH}/candidates`)
      .send([ALEX, SAM, BEA, WORKSPACE])
      .expect(200);
    expect(result.body).toMatchObject([{ id: BEA }]);
    expect(result.text).not.toContain(SAM);

    grant([ALEX, SAM], [SAM]);
    await request().post(`${PATH}/candidates`).send([SAM]).expect(200, []);
  });

  it('serves the same record on both pages without caching', async () => {
    for (const [id, role] of [
      [ALEX, 'parent'],
      [SAM, 'child'],
    ]) {
      grant([ALEX, SAM]);
      const result = await request()
        .get(`${BASE}/${id}`)
        .expect(200)
        .expect('Cache-Control', 'private, no-store');
      expect(result.body.relationships).toMatchObject([{ id: LINK.id, role }]);
    }
  });

  it('rejects self, invalid type and workspace mismatch before accessing storage', async () => {
    await request()
      .post(PATH)
      .send({ ...INPUT, otherId: ALEX.toUpperCase() })
      .expect(400);
    await request()
      .post(PATH)
      .send({ ...INPUT, role: 'friend' })
      .expect(400);
    await request().get(PATH.replace(WORKSPACE, BEA)).expect(403);
    expect(executeRawQuery).not.toHaveBeenCalled();
  });

  it('withholds the full link and blocks replacing or removing a now hidden endpoint', async () => {
    grant([ALEX]);
    const result = await request().get(PATH).expect(200);
    expect(result.body.relationships).toEqual([]);
    expect(result.text).not.toContain(SAM);
    grant([ALEX, BEA]);
    await request()
      .put(TARGET)
      .send({ ...INPUT, otherId: BEA })
      .expect(404);
    grant([ALEX]);
    await request().delete(TARGET).expect(404);
    grant([ALEX]);
    await request().post(PATH).send(INPUT).expect(404);
  });

  it('requires update permission on both people and the replacement', async () => {
    grant([ALEX, SAM], [SAM]);
    await request().post(PATH).send(INPUT).expect(403);
    grant([ALEX, SAM, BEA], [ALEX, SAM]);
    await request()
      .put(TARGET)
      .send({ ...INPUT, otherId: BEA })
      .expect(403);
    grant([ALEX, SAM], [ALEX]);
    await request().delete(TARGET).expect(403);
  });

  it('creates from the child, edits from the parent and removes from the child', async () => {
    grant([ALEX, SAM]);
    await request().post(PATH).send(INPUT).expect(204);
    expect(executeRawQuery).toHaveBeenLastCalledWith(
      expect.stringContaining('INSERT'),
      [SAM, ALEX, 'parent'],
    );
    grant([ALEX, SAM]);
    await request()
      .put(TARGET.replace(ALEX, SAM))
      .send({ ...INPUT, otherId: ALEX, role: 'godchild' })
      .expect(204);
    expect(executeRawQuery).toHaveBeenLastCalledWith(
      expect.stringContaining('UPDATE'),
      [LINK.id, 1, SAM, ALEX, 'godparent'],
    );
    grant([ALEX, SAM]);
    await request().delete(TARGET).expect(204);
    expect(executeRawQuery).toHaveBeenLastCalledWith(
      expect.stringContaining('DELETE'),
      [LINK.id, 1],
    );
  });

  it('returns conflicts on ID reuse, duplicate writes and stale edits', async () => {
    grant([ALEX, SAM]);
    await request()
      .post(PATH)
      .send({ ...INPUT, otherIdentity: BEA })
      .expect(409);
    grant([ALEX, SAM]);
    executeRawQuery
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(
        new TwentyOrmException(
          'duplicate',
          TwentyOrmExceptionCode.DUPLICATE_ENTRY_DETECTED,
        ),
      );
    await request().post(PATH).send(INPUT).expect(409);
    grant([ALEX, SAM]);
    executeRawQuery
      .mockResolvedValueOnce([LINK])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    await request().put(TARGET).send(INPUT).expect(409);
  });
});
