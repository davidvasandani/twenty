import { type QueryRunner } from 'typeorm';

import { type WorkspaceSchemaForeignKeyManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/services/workspace-schema-foreign-key-manager.service';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

// Names beginning with an underscore belong to custom objects.
export const RELATIONSHIP_TABLE_NAME = 'person_relationship';

export const createRelationshipTable = async (
  queryRunner: QueryRunner,
  schemaName: string,
  foreignKeyManager: WorkspaceSchemaForeignKeyManagerService,
) => {
  const table = `${escapeIdentifier(schemaName)}.${escapeIdentifier(RELATIONSHIP_TABLE_NAME)}`;

  await queryRunner.query(`
    CREATE TABLE ${table} (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "firstId" uuid NOT NULL,
      "secondId" uuid NOT NULL,
      "type" text NOT NULL CHECK ("type" IN ('parent','godparent','partner','sibling')),
      "revision" integer NOT NULL DEFAULT 1,
      CHECK ("firstId" <> "secondId"),
      CHECK ("type" IN ('parent','godparent') OR "firstId" < "secondId"),
      UNIQUE ("firstId", "secondId", "type")
    )
  `);
  await queryRunner.query(`CREATE INDEX ON ${table} ("secondId")`);

  for (const columnName of ['firstId', 'secondId']) {
    await foreignKeyManager.createForeignKey({
      queryRunner,
      schemaName,
      foreignKey: {
        tableName: RELATIONSHIP_TABLE_NAME,
        columnName,
        referencedTableName: 'person',
        referencedColumnName: 'id',
        onDelete: 'CASCADE',
      },
    });
  }
};
