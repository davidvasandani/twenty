import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Delete,
  ParseIntPipe,
  Post,
  Query,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

import { doNotTranslate } from 'twenty-shared/i18n';
import { ApiPath } from 'twenty-shared/types';

import { AuthRestApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-rest-api-exception.filter';
import { participantIds } from 'src/engine/core-modules/life-event/life-event.input';
import { relationshipInput } from 'src/engine/core-modules/person-relationships/relationship';
import { PersonRelationshipsService } from 'src/engine/core-modules/person-relationships/person-relationships.service';
import { AccessPolicyGuard } from 'src/engine/guards/access-policy.guard';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PermissionsRestApiExceptionFilter } from 'src/engine/permissions/utils/permissions-rest-api-exception.filter';

const parseInput = (body: unknown) => {
  const result = relationshipInput.safeParse(body);

  if (!result.success) {
    throw new BadRequestException();
  }

  return result.data;
};

@Controller(`${ApiPath.Rest}/person-relationships/:workspaceId/:personId`)
@UseGuards(
  JwtAuthGuard,
  AccessPolicyGuard({
    authPrincipals: {
      userSession: {
        standard: true,
        impersonated: false,
        playground: false,
        workspaceAgnostic: false,
      },
      apiKey: false,
      oauthClient: false,
      application: false,
    },
    requiredPermissionFlags: [],
  }),
  CustomPermissionGuard,
)
@UseFilters(AuthRestApiExceptionFilter, PermissionsRestApiExceptionFilter)
export class PersonRelationshipsController {
  constructor(private readonly service: PersonRelationshipsService) {}

  @Get()
  @Header(doNotTranslate('Cache-Control'), doNotTranslate('private, no-store'))
  get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
  ) {
    return this.service.list(workspaceId.toLowerCase(), personId.toLowerCase());
  }

  @Post('candidates')
  @HttpCode(200)
  @Header(doNotTranslate('Cache-Control'), doNotTranslate('private, no-store'))
  candidates(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Body() body: unknown,
  ) {
    const result = participantIds.safeParse(body);

    if (!result.success) {
      throw new BadRequestException();
    }

    return this.service.candidates(
      workspaceId.toLowerCase(),
      personId.toLowerCase(),
      result.data,
    );
  }

  @Post()
  @HttpCode(204)
  create(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Body() body: unknown,
  ) {
    return this.service.change(
      workspaceId.toLowerCase(),
      personId.toLowerCase(),
      parseInput(body),
    );
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('revision', ParseIntPipe) revision: number,
    @Body() body: unknown,
  ) {
    return this.service.change(
      workspaceId.toLowerCase(),
      personId.toLowerCase(),
      parseInput(body),
      { id, revision },
    );
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('revision', ParseIntPipe) revision: number,
  ) {
    return this.service.change(
      workspaceId.toLowerCase(),
      personId.toLowerCase(),
      null,
      { id, revision },
    );
  }
}
