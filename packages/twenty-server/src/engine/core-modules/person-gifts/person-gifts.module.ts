import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from 'src/engine/core-modules/auth/auth.module';
import { PersonGiftsController } from 'src/engine/core-modules/person-gifts/person-gifts.controller';
import { PersonGiftsEntity } from 'src/engine/core-modules/person-gifts/person-gifts.entity';
import { PersonGiftsService } from 'src/engine/core-modules/person-gifts/person-gifts.service';
import { PermissionsModule } from 'src/engine/permissions/permissions.module';
import { provideWorkspaceScopedRepository } from 'src/engine/twenty-orm/workspace-scoped-repository/provide-workspace-scoped-repository';
import { WorkspaceCacheStorageModule } from 'src/engine/workspace-cache-storage/workspace-cache-storage.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([PersonGiftsEntity]),
    AuthModule,
    PermissionsModule,
    WorkspaceCacheStorageModule,
  ],
  controllers: [PersonGiftsController],
  providers: [
    PersonGiftsService,
    provideWorkspaceScopedRepository(PersonGiftsEntity),
  ],
})
export class PersonGiftsModule {}
