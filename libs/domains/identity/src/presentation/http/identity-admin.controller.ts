import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
  ApiQueryParams,
} from '@pilo/http';
import { RemoveAccountAvatar } from '../../application/change-account-avatar.js';
import { ChangeAccountAccess } from '../../application/change-account-access.js';
import { ConfigureOAuthProvider } from '../../application/configure-oauth-provider.js';
import { ListOAuthProviders } from '../../application/list-oauth-providers.js';
import { RemoveOAuthProvider } from '../../application/remove-oauth-provider.js';
import { FindAccount } from '../../application/find-account.js';
import { ListAccounts } from '../../application/list-accounts.js';
import { DeleteAccount } from '../../application/delete-account.js';
import { ManageAccount } from '../../application/manage-account.js';
import { TurnOffAccountTwoFactor } from '../../application/turn-off-account-two-factor.js';
import type { Account } from '../../domain/account.js';
import { GetIdentitySettings } from '../../application/get-identity-settings.js';
import { UpdateIdentitySettings } from '../../application/update-identity-settings.js';
import { ACCOUNT_ID_EXAMPLE } from './identity.constants.js';
import {
  toAccountResponse,
  toAdminAccountListResponse,
  toAdminAccountResponse,
  toIdentityHttpError,
  toIdentitySettingsResponse,
  toConfigureOAuthProviderInput,
  toOAuthProviderResponse,
} from './identity.mapper.js';
import {
  ACCOUNT_LIST_RESPONSE_OPENAPI,
  ADMIN_ACCOUNT_RESPONSE_OPENAPI,
  ACCOUNT_RESPONSE_OPENAPI,
  accountListQuerySchema,
  CHANGE_ACCESS_OPENAPI,
  changeAccessSchema,
  CONFIGURE_OAUTH_PROVIDER_OPENAPI,
  configureOAuthProviderSchema,
  IDENTITY_SETTINGS_OPENAPI,
  IDENTITY_SETTINGS_RESPONSE_OPENAPI,
  identitySettingsSchema,
  OAUTH_PROVIDER_LIST_RESPONSE_OPENAPI,
  OAUTH_PROVIDER_RESPONSE_OPENAPI,
  oauthProviderParamSchema,
} from './identity.schemas.js';
import type {
  AdminAccountListResponse,
  AdminAccountResponse,
  AccountResponse,
  AccountListQuery,
  ChangeAccessBody,
  ConfigureOAuthProviderBody,
  IdentitySettingsBody,
  IdentitySettingsResponse,
  OAuthProviderListResponse,
  OAuthProviderParam,
  OAuthProviderResponse,
} from './identity.types.js';

@AdminRoute(ADMIN_AREAS.identity)
@Controller('admin')
export class IdentityAdminController {
  constructor(
    @Inject(RemoveAccountAvatar) private readonly removeAvatar: RemoveAccountAvatar,
    @Inject(GetIdentitySettings) private readonly getSettings: GetIdentitySettings,
    @Inject(UpdateIdentitySettings) private readonly updateSettings: UpdateIdentitySettings,
    @Inject(FindAccount) private readonly findAccount: FindAccount,
    @Inject(ListAccounts) private readonly listAccounts: ListAccounts,
    @Inject(ManageAccount) private readonly manageAccount: ManageAccount,
    @Inject(DeleteAccount) private readonly deleteAccount: DeleteAccount,
    @Inject(TurnOffAccountTwoFactor) private readonly turnOffTwoFactor: TurnOffAccountTwoFactor,
    @Inject(ChangeAccountAccess) private readonly changeAccess: ChangeAccountAccess,
    @Inject(ListOAuthProviders) private readonly listProviders: ListOAuthProviders,
    @Inject(ConfigureOAuthProvider) private readonly configureProvider: ConfigureOAuthProvider,
    @Inject(RemoveOAuthProvider) private readonly removeProvider: RemoveOAuthProvider,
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
      '`signUpAccess`: `GRANTED` (default) or `WAITLIST` for new accounts. `passwordResetUrlTemplate`: link of the customer front where people set a new password. `sessions`: how long sessions last (`idleDays` 30, `maxDays` null, `extendAfterHours` 24 by default); a lower limit ends the open sessions already past it at their next request.',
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
  @ApiOperation({
    summary: 'List the accounts of the instance, newest first',
    description:
      '`q` is the start of an email address; `access` keeps one access level. Each account has its verification and last sign-in dates and its sign-in methods.',
  })
  @ApiQueryParams(accountListQuerySchema)
  @ApiResponse({ status: 200, schema: ACCOUNT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async list(
    @Query(new ZodValidationPipe(accountListQuerySchema)) query: AccountListQuery,
  ): Promise<AdminAccountListResponse> {
    if (query.email !== undefined) {
      const account = await this.findAccount.execute({ email: query.email });
      return toAdminAccountListResponse({
        items: account
          ? [{ account, signInMethods: await this.listAccounts.signInMethodsOf(account.id) }]
          : [],
        next: null,
      });
    }
    return toAdminAccountListResponse(
      await this.listAccounts.execute({
        query: query.q,
        access: query.access,
        status: query.status,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }

  @Post('accounts/:id/suspend')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Suspend an account',
    description:
      'Ends its sessions; every sign-in (password, code, OAuth) is refused with 403 `ACCOUNT_SUSPENDED` until it is reinstated. Its organizations and subscriptions do not change.',
  })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ADMIN_ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async suspend(@Param('id') id: string): Promise<AdminAccountResponse> {
    try {
      return await this.adminAccount(await this.manageAccount.suspend(id));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('accounts/:id/reinstate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reinstate a suspended account' })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ADMIN_ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async reinstate(@Param('id') id: string): Promise<AdminAccountResponse> {
    try {
      return await this.adminAccount(await this.manageAccount.reinstate(id));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Delete('accounts/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an account',
    description:
      'Deletes the account, its sessions and sign-in methods; its PERSONAL organization is deleted and it leaves the other organizations. Its address can sign up again. Refused with 409 `ACCOUNT_OWNS_ORGANIZATIONS` while it owns a TEAM organization, and 409 `ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS` while one of its organizations has a running paid subscription; `details.organizations` lists the organizations that block.',
  })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404, 409)
  async delete(@Param('id') id: string): Promise<void> {
    try {
      await this.deleteAccount.execute(id);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Delete('accounts/:id/avatar')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove the photo of an account',
    description:
      'Whatever its source: an uploaded photo, the application’s address or a sign-in provider’s. For an offensive photo, for example. The admin never uploads one: the person chooses their own (ADR-027 § 5).',
  })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404)
  async deleteAvatar(@Param('id') id: string): Promise<void> {
    try {
      await this.removeAvatar.execute(id);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Delete('accounts/:id/two-factor')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Turn the two-factor authentication of an account off',
    description:
      'For a person who lost their authenticator application and their recovery codes. Removes the secret, the recovery codes and any pending setup: the account signs in with its first step alone (password or provider) and may turn two-factor on again. When two-factor was on, a factor is gone: its sessions end (`session.revoked`, reason `admin`) and the account’s address is told by email (`two_factor_disabled`). Succeeds as well when two-factor was not on.',
  })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404)
  async resetTwoFactor(@Param('id') id: string): Promise<void> {
    try {
      await this.turnOffTwoFactor.execute(id);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Delete('accounts/:id/sessions')
  @HttpCode(204)
  @ApiOperation({ summary: 'End every session of an account (signs it out everywhere)' })
  @ApiParam({ name: 'id', example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404)
  async endSessions(@Param('id') id: string): Promise<void> {
    try {
      await this.manageAccount.endSessions(id);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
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

  @Get('identity/oauth-providers')
  @ApiOperation({ summary: 'List the OAuth providers of the instance (secrets never returned)' })
  @ApiResponse({ status: 200, schema: OAUTH_PROVIDER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async providers(): Promise<OAuthProviderListResponse> {
    return { items: (await this.listProviders.execute()).map(toOAuthProviderResponse) };
  }

  @Put('identity/oauth-providers/:provider')
  @ApiOperation({
    summary: 'Configure an OAuth provider: a built-in one (id = type) or an OIDC provider (own id)',
    description:
      'Secrets (client secret, Apple private key) are encrypted and write-only. Register `redirectUri` at the provider. Types: google, github, microsoft (tenantId), apple (teamId, keyId, privateKey), gitlab (issuer), linkedin, discord, slack, oidc (displayName, discoveryUrl, scopes). On an operated instance `discoveryUrl` and `issuer` must name a public host: credentials in the URL, a private, loopback, link-local or reserved address, or a name resolving to one, is refused (422 OAUTH_PROVIDER_URL_REFUSED). A self-hosted instance accepts any HTTPS URL.',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiBody({ schema: CONFIGURE_OAUTH_PROVIDER_OPENAPI })
  @ApiResponse({ status: 200, schema: OAUTH_PROVIDER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 422)
  async configure(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(configureOAuthProviderSchema)) body: ConfigureOAuthProviderBody,
  ): Promise<OAuthProviderResponse> {
    try {
      return toOAuthProviderResponse(
        await this.configureProvider.execute(toConfigureOAuthProviderInput(provider, body)),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Delete('identity/oauth-providers/:provider')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an OAuth provider' })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiResponse({ status: 204, description: 'Provider removed.' })
  @ApiErrorResponses(401, 422)
  async remove(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
  ): Promise<void> {
    try {
      await this.removeProvider.execute({ provider });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  private async adminAccount(account: Account): Promise<AdminAccountResponse> {
    return toAdminAccountResponse({
      account,
      signInMethods: await this.listAccounts.signInMethodsOf(account.id),
    });
  }
}
