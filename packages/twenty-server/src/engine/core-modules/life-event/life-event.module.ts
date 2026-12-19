import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { LifeEventController } from 'src/engine/core-modules/life-event/life-event.controller';
import { LifeEventEntity } from 'src/engine/core-modules/life-event/life-event.entity';
import { LifeEventService } from 'src/engine/core-modules/life-event/life-event.service';
import { PermissionsModule } from 'src/engine/permissions/permissions.module';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([LifeEventEntity]),
    AuthModule,
    PermissionsModule,
    WorkspaceCacheStorageModule,
  ],
  controllers: [LifeEventController],
  providers: [
    LifeEventService,
    provideWorkspaceScopedRepository(LifeEventEntity),
  ],
})
export class LifeEventModule {}
