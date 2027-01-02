import { Module } from '@nestjs/common';

import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { PersonRelationshipsController } from 'src/engine/core-modules/person-relationships/person-relationships.controller';
import { PersonRelationshipsService } from 'src/engine/core-modules/person-relationships/person-relationships.service';
import { PermissionsModule } from 'src/engine/permissions/permissions.module';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';

@Module({
  imports: [AuthModule, PermissionsModule, WorkspaceCacheStorageModule],
  controllers: [PersonRelationshipsController],
  providers: [PersonRelationshipsService],
})
export class PersonRelationshipsModule {}
