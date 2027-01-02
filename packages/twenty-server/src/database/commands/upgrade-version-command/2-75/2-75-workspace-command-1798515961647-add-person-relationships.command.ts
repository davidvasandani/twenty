import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { createRelationshipTable, RELATIONSHIP_TABLE_NAME } from 'src/engine/core-modules/person-relationships/create-relationship-table';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { WorkspaceSchemaManagerService } from 'src/engine/twenty-orm/workspace-schema-manager/workspace-schema-manager.service';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';

@RegisteredWorkspaceCommand('2.75.0', 1798515961647)
@Command({
  name: 'upgrade:2-75:add-person-relationships',
  description: 'Link pairs of People in a workspace',
})
export class AddPersonRelationshipsCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly schemaManager: WorkspaceSchemaManagerService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({ workspaceId, dataSource, options }: RunOnWorkspaceArgs) {
    if (!isDefined(dataSource) || options.dryRun) {
      return;
    }

    const schemaName = getWorkspaceSchemaName(workspaceId);

    await dataSource.transaction(async (manager) => {
      const [status] = await manager.query(
        'SELECT to_regclass($1) IS NOT NULL AND to_regclass($2) IS NULL AS needed',
        [`${schemaName}.person`, `${schemaName}.${RELATIONSHIP_TABLE_NAME}`],
      );

      if (status.needed && isDefined(manager.queryRunner)) {
        await manager.query("SET LOCAL lock_timeout = '5s'");
        await createRelationshipTable(manager.queryRunner, schemaName, this.schemaManager.foreignKeyManager);
      }
    });
  }
}
