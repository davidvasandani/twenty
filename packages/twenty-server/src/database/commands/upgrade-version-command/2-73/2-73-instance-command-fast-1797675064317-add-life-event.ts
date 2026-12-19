import { QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.73.0', 1797675064317)
export class AddLifeEventFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "core"."lifeEvent" ("workspaceId" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "authorId" uuid NOT NULL, "revision" integer NOT NULL DEFAULT \'1\', "type" character varying NOT NULL, "occurredOn" date NOT NULL, "summary" text NOT NULL, "personIds" uuid array NOT NULL, "personIdentities" jsonb NOT NULL, "participated" boolean NOT NULL, "inPerson" boolean NOT NULL, CONSTRAINT "PK_467fe64d710aeb534f553b58168" PRIMARY KEY ("id"))');
    await queryRunner.query('CREATE INDEX "IDX_LIFE_EVENT_WORKSPACE_DATE" ON "core"."lifeEvent" ("workspaceId", "occurredOn") ');
    await queryRunner.query('CREATE INDEX "IDX_LIFE_EVENT_PEOPLE" ON "core"."lifeEvent" USING GIN ("personIds")');
    await queryRunner.query('ALTER TABLE "core"."lifeEvent" ADD CONSTRAINT "FK_d766a2547ca1903e81070bed630" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "core"."lifeEvent" DROP CONSTRAINT "FK_d766a2547ca1903e81070bed630"');
    await queryRunner.query('DROP INDEX "core"."IDX_LIFE_EVENT_WORKSPACE_DATE"');
    await queryRunner.query('DROP TABLE "core"."lifeEvent"');
  }
}
