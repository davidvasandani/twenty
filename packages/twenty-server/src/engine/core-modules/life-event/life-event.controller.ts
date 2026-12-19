import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

import { ApiPath } from 'twenty-shared/types';

import { AuthRestApiExceptionFilter } from 'src/engine/core-modules/auth/filters/auth-rest-api-exception.filter';
import {
  lifeEventInput,
  participantIds,
} from 'src/engine/core-modules/life-event/life-event.input';
import { LifeEventService } from 'src/engine/core-modules/life-event/life-event.service';
import { AccessPolicyGuard } from 'src/engine/guards/access-policy.guard';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PermissionsRestApiExceptionFilter } from 'src/engine/permissions/utils/permissions-rest-api-exception.filter';

const parseInput = (body: unknown) => {
  const result = lifeEventInput.safeParse(body);

  if (!result.success) {
    throw new BadRequestException();
  }

  return result.data;
};

@Controller(`${ApiPath.Rest}/life-events`)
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
export class LifeEventController {
  constructor(private readonly service: LifeEventService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  history(@Query('personId', ParseUUIDPipe) personId: string) {
    return this.service.history(personId.toLowerCase());
  }

  @Post('participants')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  participants(@Body() body: unknown) {
    const result = participantIds.safeParse(body);
    if (!result.success) {
      throw new BadRequestException();
    }
    return this.service.participants(result.data);
  }

  @Post()
  @HttpCode(204)
  create(@Body() body: unknown) {
    return this.service.create(parseInput(body));
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('revision', ParseIntPipe) revision: number,
    @Body() body: unknown,
  ) {
    return this.service.change(id, revision, parseInput(body));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('revision', ParseIntPipe) revision: number,
  ) {
    return this.service.change(id, revision, null);
  }
}
