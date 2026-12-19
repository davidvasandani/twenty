import { Command } from 'nest-commander';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { getWorkspaceSchemaName } from 'src/engine/workspace-datasource/utils/get-workspace-schema-name.util';
import { escapeIdentifier } from 'src/engine/workspace-manager/workspace-migration/utils/remove-sql-injection.util';

@RegisteredWorkspaceCommand('2.73.0', 1797675533911)
@Command({
  name: 'upgrade:2-73:add-life-event-identity',
  description: 'Distinguish replacement People in shared life events',
})
export class AddLifeEventIdentityCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(protected readonly workspaceIteratorService: WorkspaceIteratorService) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({workspaceId, dataSource, options}: RunOnWorkspaceArgs): Promise<void> {
    if (!isDefined(dataSource) || options.dryRun) {
      return;
    }
    const schema = escapeIdentifier(getWorkspaceSchemaName(workspaceId));

    // A constant for pre-existing IDs avoids rewriting the table. Only new rows need a fresh generation.
    await dataSource.transaction(async (manager) => {
      await manager.query("SET LOCAL lock_timeout = '5s'");
      await manager.query(`ALTER TABLE IF EXISTS ${schema}."person"
        ADD COLUMN IF NOT EXISTS "_life_event_identity" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
        ALTER COLUMN "_life_event_identity" SET DEFAULT gen_random_uuid()`);
    });
  }
}
