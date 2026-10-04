import { Body, Controller, Get, Inject, Param, Patch, Put, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminRoute, ApiErrorResponses, ZodValidationPipe } from '@pilo-platform/http';
import { ChangeAccountAccess } from '../../application/change-account-access.js';
import { FindAccount } from '../../application/find-account.js';
import { GetIdentitySettings } from '../../application/get-identity-settings.js';
import { UpdateIdentitySettings } from '../../application/update-identity-settings.js';
import { ACCOUNT_ID_EXAMPLE } from './identity.constants.js';
import {
  toAccountResponse,
  toIdentityHttpError,
  toIdentitySettingsResponse,
} from './identity.mapper.js';
import {
  ACCOUNT_LIST_RESPONSE_OPENAPI,
  ACCOUNT_RESPONSE_OPENAPI,
  accountSearchSchema,
  CHANGE_ACCESS_OPENAPI,
  changeAccessSchema,
  IDENTITY_SETTINGS_OPENAPI,
  IDENTITY_SETTINGS_RESPONSE_OPENAPI,
  identitySettingsSchema,
} from './identity.schemas.js';
import type {
  AccountListResponse,
  AccountResponse,
  AccountSearchQuery,
  ChangeAccessBody,
  IdentitySettingsBody,
  IdentitySettingsResponse,
} from './identity.types.js';

@ApiTags('Admin · Identity')
@AdminRoute()
@Controller('admin')
export class IdentityAdminController {
  constructor(
    @Inject(GetIdentitySettings) private readonly getSettings: GetIdentitySettings,
    @Inject(UpdateIdentitySettings) private readonly updateSettings: UpdateIdentitySettings,
    @Inject(FindAccount) private readonly findAccount: FindAccount,
    @Inject(ChangeAccountAccess) private readonly changeAccess: ChangeAccountAccess,
  ) {}

  @Get('identity/settings')
  @ApiOperation({ summary: 'Read the identity settings' })
  @ApiResponse({ status: 200, schema: IDENTITY_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async readSettings(): Promise<IdentitySettingsResponse> {
    return toIdentitySettingsResponse(await this.getSettings.execute());
  }

  @Put('identity/settings')
  @ApiOperation({
    summary: 'Replace the identity settings',
    description:
      '`signUpAccess`: `GRANTED` (default) or `WAITLIST` for new accounts. `passwordResetUrlTemplate`: link of the customer front where people set a new password.',
  })
  @ApiBody({ schema: IDENTITY_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: IDENTITY_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async replaceSettings(
    @Body(new ZodValidationPipe(identitySettingsSchema)) body: IdentitySettingsBody,
  ): Promise<IdentitySettingsResponse> {
    try {
      return toIdentitySettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Get('accounts')
  @ApiOperation({ summary: 'Find an account by email' })
  @ApiQuery({ name: 'email', required: true, example: 'ada@example.com' })
  @ApiResponse({ status: 200, schema: ACCOUNT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async search(
    @Query(new ZodValidationPipe(accountSearchSchema)) query: AccountSearchQuery,
  ): Promise<AccountListResponse> {
    const account = await this.findAccount.execute(query);
    return { items: account ? [toAccountResponse(account)] : [] };
  }

  @Patch('accounts/:id')
  @ApiOperation({ summary: 'Change the access of an account (e.g. grant a waiting tester)' })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_ACCESS_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async updateAccess(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changeAccessSchema)) body: ChangeAccessBody,
  ): Promise<AccountResponse> {
    try {
      return toAccountResponse(await this.changeAccess.execute({ accountId: id, ...body }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
