import { QueryRunner } from 'typeorm';

import { RegisteredInstanceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-instance-command.decorator';
import { FastInstanceCommand } from 'src/engine/core-modules/upgrade/interfaces/fast-instance-command.interface';

@RegisteredInstanceCommand('2.73.0', 1797700902051)
export class AddPersonGiftsFastInstanceCommand implements FastInstanceCommand {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "core"."personGifts" ("workspaceId" uuid NOT NULL, "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "personId" uuid NOT NULL, "personIdentity" uuid NOT NULL, "revision" integer NOT NULL, "preferences" text NOT NULL, "gifts" jsonb NOT NULL, CONSTRAINT "PK_4d66e6ef4e0ec4cc48aaacef32c" PRIMARY KEY ("id"))');
    await queryRunner.query('CREATE UNIQUE INDEX "IDX_PERSON_GIFTS_OWNER" ON "core"."personGifts" ("workspaceId", "personId", "personIdentity") ');
    await queryRunner.query('ALTER TABLE "core"."personGifts" ADD CONSTRAINT "FK_0ab88de16570e002a095f6492db" FOREIGN KEY ("workspaceId") REFERENCES "core"."workspace"("id") ON DELETE CASCADE ON UPDATE NO ACTION');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "core"."personGifts" DROP CONSTRAINT "FK_0ab88de16570e002a095f6492db"');
    await queryRunner.query('DROP INDEX "core"."IDX_PERSON_GIFTS_OWNER"');
    await queryRunner.query('DROP TABLE "core"."personGifts"');
  }
}
