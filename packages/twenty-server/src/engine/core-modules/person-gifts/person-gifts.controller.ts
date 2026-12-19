import {
  BadRequestException,
  Body,
  Controller,
  Get,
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
import { personGiftsInput } from 'src/engine/core-modules/person-gifts/person-gifts.input';
import { PersonGiftsService } from 'src/engine/core-modules/person-gifts/person-gifts.service';
import { AccessPolicyGuard } from 'src/engine/guards/access-policy.guard';
import { CustomPermissionGuard } from 'src/engine/guards/custom-permission.guard';
import { JwtAuthGuard } from 'src/engine/guards/jwt-auth.guard';
import { PermissionsRestApiExceptionFilter } from 'src/engine/permissions/utils/permissions-rest-api-exception.filter';

const parseInput = (body: unknown) => {
  const result = personGiftsInput.safeParse(body);

  if (!result.success) {
    throw new BadRequestException();
  }

  return result.data;
};

@Controller(`${ApiPath.Rest}/person-gifts/:workspaceId/:personId`)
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
export class PersonGiftsController {
  constructor(private readonly service: PersonGiftsService) {}

  @Get()
  @Header(doNotTranslate('Cache-Control'), doNotTranslate('private, no-store'))
  get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
  ) {
    return this.service.get(workspaceId.toLowerCase(), personId.toLowerCase());
  }

  @Put()
  @HttpCode(204)
  save(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('personId', ParseUUIDPipe) personId: string,
    @Body() body: unknown,
  ) {
    return this.service.save(
      workspaceId.toLowerCase(),
      personId.toLowerCase(),
      parseInput(body),
    );
  }
}
