import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientIpHeader,
  ApiErrorCodes,
  ApiSessionTokenHeader,
  ClientIp,
  RUNTIME_AREAS,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
} from '@pilo/http';
import { CompleteProviderLink } from '../../application/complete-provider-link.js';
import { ListSignInMethods } from '../../application/list-sign-in-methods.js';
import { StartProviderLink } from '../../application/start-provider-link.js';
import { UnlinkProvider } from '../../application/unlink-provider.js';
import { IDENTITY_ERROR_CODES } from './identity.constants.js';
import { toIdentityHttpError, toSignInMethodsResponse } from './identity.mapper.js';
import {
  COMPLETE_OAUTH_OPENAPI,
  completeOAuthSchema,
  OAUTH_START_RESPONSE_OPENAPI,
  oauthProviderParamSchema,
  SIGN_IN_METHODS_RESPONSE_OPENAPI,
  START_PROVIDER_LINK_OPENAPI,
  startProviderLinkSchema,
  UNLINK_PROVIDER_OPENAPI,
  unlinkProviderSchema,
} from './identity.schemas.js';
import type {
  CompleteOAuthBody,
  OAuthProviderParam,
  OAuthStartResponse,
  SignInMethodsResponse,
  StartProviderLinkBody,
  UnlinkProviderBody,
} from './identity.types.js';

// How the signed-in person's account signs in (#424): its password and the providers linked to
// it, linking one and unlinking one. The API key authenticates the caller, the session token
// (X-Session-Token) the person.
@ApiTags('Account')
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller('me/sign-in-methods')
export class SignInMethodsController {
  constructor(
    @Inject(ListSignInMethods) private readonly listSignInMethods: ListSignInMethods,
    @Inject(StartProviderLink) private readonly startProviderLink: StartProviderLink,
    @Inject(CompleteProviderLink) private readonly completeProviderLink: CompleteProviderLink,
    @Inject(UnlinkProvider) private readonly unlinkProvider: UnlinkProvider,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'account.listSignInMethods',
    summary: 'How the own account signs in: a password or not, and its linked providers',
    description:
      'Not paged: an account has a handful of sign-in methods at most. `providers` lists the provider identities linked to the account, oldest first, each with the address the provider gave for it (it may differ from the account’s `email`, and is null for an identity linked before it was kept, until that identity signs in again). A provider the instance no longer enables stays listed and can be unlinked.',
  })
  @ApiResponse({ status: 200, schema: SIGN_IN_METHODS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async list(@SessionToken() sessionToken: string): Promise<SignInMethodsResponse> {
    try {
      return toSignInMethodsResponse(await this.listSignInMethods.execute({ sessionToken }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post(':provider/link')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.startProviderLink',
    summary: 'Start linking a provider to the own account: the provider URL to redirect to',
    description:
      'Answers like the start of an OAuth sign-in: redirect the browser to `url`, bind `state` to the browser and check it on your callback page, then complete the link with the same session. The state is valid 10 minutes and belongs to the session and the account that started it: no other session completes it, and it never signs anybody in. An account with a password gives it (`currentPassword`): `CURRENT_PASSWORD_REQUIRED` (400) without it, `INVALID_CURRENT_PASSWORD` (403) with `details.remainingAttempts`, and 5 wrong passwords lock the account’s password checks for 60 seconds (`TOO_MANY_ATTEMPTS`, `retryAfter`), the same count as the other account routes. An account that signs in with providers only has no password to give. `OAUTH_PROVIDER_NOT_CONFIGURED` (422): the provider is not enabled. `SIGN_IN_METHOD_ALREADY_LINKED` (409): the account already signs in with this provider. Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: START_PROVIDER_LINK_OPENAPI })
  @ApiResponse({ status: 200, schema: OAUTH_START_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.currentPasswordRequired, IDENTITY_ERROR_CODES.invalidRequest],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.invalidCurrentPassword],
    409: [IDENTITY_ERROR_CODES.signInMethodAlreadyLinked],
    422: [IDENTITY_ERROR_CODES.oauthProviderNotConfigured],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async link(
    @SessionToken() sessionToken: string,
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(startProviderLinkSchema)) body: StartProviderLinkBody,
    @ClientIp() clientIp: string,
  ): Promise<OAuthStartResponse> {
    try {
      return await this.startProviderLink.execute({ ...body, provider, sessionToken, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post(':provider/link/complete')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.completeProviderLink',
    summary: 'Finish linking a provider with what it put on your callback page',
    description:
      'Answers the account’s sign-in methods, the provider among them, and tells the account’s address by email. The account keeps its `email`, no account is merged and no session is opened: the session used stays the person’s. `OAUTH_STATE_INVALID` (400): the state is unknown, already used or expired, was started by another session or another account, or is a sign-in’s; a state refused for its owner stays valid for that owner. `OAUTH_DENIED` (403): cancelled at the provider. `PROVIDER_IDENTITY_IN_USE` (409): the identity the provider answered with already signs another account in (which one is never said). `SIGN_IN_METHOD_ALREADY_LINKED` (409): the account signs in with this provider already. `OAUTH_EMAIL_REQUIRED` (422): the provider gave no address it verified. `OAUTH_FAILED` (502) carries `details.reason`. Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: COMPLETE_OAUTH_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGN_IN_METHODS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest, IDENTITY_ERROR_CODES.oauthStateInvalid],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.oauthDenied],
    409: [
      IDENTITY_ERROR_CODES.providerIdentityInUse,
      IDENTITY_ERROR_CODES.signInMethodAlreadyLinked,
    ],
    422: [IDENTITY_ERROR_CODES.oauthEmailRequired, IDENTITY_ERROR_CODES.oauthProviderNotConfigured],
    429: [],
    502: [IDENTITY_ERROR_CODES.oauthFailed],
  })
  async completeLink(
    @SessionToken() sessionToken: string,
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(completeOAuthSchema)) body: CompleteOAuthBody,
    @ClientIp() clientIp: string,
  ): Promise<SignInMethodsResponse> {
    try {
      return toSignInMethodsResponse(
        await this.completeProviderLink.execute({ ...body, provider, sessionToken, clientIp }),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post(':provider/unlink')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.unlinkProvider',
    summary: 'Unlink a provider from the own account',
    description:
      'The account no longer signs in with this provider (every identity of it is removed). The person’s other sessions end, the session used stays valid, and the account’s address is told by email. An account with a password gives it, as to link a provider (`CURRENT_PASSWORD_REQUIRED`, `INVALID_CURRENT_PASSWORD`, `TOO_MANY_ATTEMPTS`). `SIGN_IN_METHOD_NOT_LINKED` (404): the account does not sign in with this provider. `LAST_SIGN_IN_METHOD` (409): it is the account’s only way to sign in (no password, no other provider); a password is set with a password reset. The provider need not be enabled any more. Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: UNLINK_PROVIDER_OPENAPI })
  @ApiResponse({ status: 204, description: 'Provider unlinked.' })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.currentPasswordRequired, IDENTITY_ERROR_CODES.invalidRequest],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.invalidCurrentPassword],
    404: [IDENTITY_ERROR_CODES.signInMethodNotLinked],
    409: [IDENTITY_ERROR_CODES.lastSignInMethod],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async unlink(
    @SessionToken() sessionToken: string,
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(unlinkProviderSchema)) body: UnlinkProviderBody,
    @ClientIp() clientIp: string,
  ): Promise<void> {
    try {
      await this.unlinkProvider.execute({ ...body, provider, sessionToken, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
