import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientUserAgentHeader,
  SessionClientInterceptor,
} from './session-client.interceptor.js';
import {
  ApiClientIpHeader,
  ClientIp,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageOf,
  pageQuerySchema,
  type PageQuery,
} from '@pilo/http';
import { CompleteOAuth } from '../../application/complete-oauth.js';
import { DescribeEarlyAccess } from '../../application/describe-early-access.js';
import { ListSignInProviders } from '../../application/list-sign-in-providers.js';
import { StartOAuth } from '../../application/start-oauth.js';
import { toIdentityHttpError, toSignedInResponse } from './identity.mapper.js';
import { IDENTITY_ERROR_CODES, TWO_FACTOR_REQUIRED_DESCRIPTION } from './identity.constants.js';
import {
  COMPLETE_OAUTH_OPENAPI,
  completeOAuthSchema,
  OAUTH_START_RESPONSE_OPENAPI,
  oauthProviderParamSchema,
  SIGN_IN_PROVIDER_LIST_RESPONSE_OPENAPI,
  SIGNED_IN_RESPONSE_OPENAPI,
  START_OAUTH_OPENAPI,
  startOAuthSchema,
} from './identity.schemas.js';
import type {
  CompleteOAuthBody,
  OAuthProviderParam,
  OAuthStartResponse,
  SignedInResponse,
  SignInProviderListResponse,
  StartOAuthBody,
} from './identity.types.js';

// OAuth sign-in through the caller's front: Pilo gives the provider URL, the front's
// callback page receives the code and hands it back here.
@ApiTags('Auth')
@RuntimeRoute(RUNTIME_AREAS.authFlows)
@UseInterceptors(SessionClientInterceptor)
@ApiClientUserAgentHeader()
@Controller('auth/oauth')
export class OAuthController {
  constructor(
    @Inject(StartOAuth) private readonly startOAuth: StartOAuth,
    @Inject(CompleteOAuth) private readonly completeOAuth: CompleteOAuth,
    @Inject(ListSignInProviders) private readonly listProviders: ListSignInProviders,
    @Inject(DescribeEarlyAccess) private readonly describeEarlyAccess: DescribeEarlyAccess,
  ) {}

  @Get('providers')
  @ApiOperation({
    operationId: 'auth.listOAuthProviders',
    summary: 'The OAuth providers to show on the sign-in page (enabled ones)',
  })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: SIGN_IN_PROVIDER_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
  })
  async providers(
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<SignInProviderListResponse> {
    return pageOf(await this.listProviders.execute(), page, (item) => item.provider);
  }

  @Post(':provider/start')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.startOAuth',
    summary: 'Start an OAuth sign-in: the provider URL to redirect the browser to',
    description:
      'Bind the returned `state` to the browser (e.g. in a cookie) and check it when the provider comes back to your callback page. Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: START_OAUTH_OPENAPI })
  @ApiResponse({ status: 200, schema: OAUTH_START_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    422: [IDENTITY_ERROR_CODES.oauthProviderNotConfigured],
    429: [],
  })
  async start(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(startOAuthSchema)) body: StartOAuthBody,
    @ClientIp() clientIp: string,
  ): Promise<OAuthStartResponse> {
    try {
      return await this.startOAuth.execute({ provider, locale: body.locale, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post(':provider/callback')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.completeOAuth',
    summary: 'Finish an OAuth sign-in with what the provider put on your callback page',
    description: `Signs the person in, creating the account the first time (verified email, instance sign-up access). \`OAUTH_DENIED\`: cancelled at the provider. \`EMAIL_ALREADY_USED\`: the address belongs to an account that signs in with its email. \`OAUTH_STATE_INVALID\`: unknown, used or expired attempt. ${TWO_FACTOR_REQUIRED_DESCRIPTION} The state is spent all the same.`,
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: COMPLETE_OAUTH_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.oauthStateInvalid],
    401: [],
    403: [
      IDENTITY_ERROR_CODES.accountSuspended,
      IDENTITY_ERROR_CODES.oauthDenied,
      IDENTITY_ERROR_CODES.twoFactorRequired,
    ],
    409: [IDENTITY_ERROR_CODES.emailAlreadyUsed],
    422: [IDENTITY_ERROR_CODES.oauthEmailRequired, IDENTITY_ERROR_CODES.oauthProviderNotConfigured],
    429: [],
    502: [IDENTITY_ERROR_CODES.oauthFailed],
  })
  async callback(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(completeOAuthSchema)) body: CompleteOAuthBody,
    @ClientIp() clientIp: string,
  ): Promise<SignedInResponse> {
    try {
      const signedIn = await this.completeOAuth.execute({ provider, ...body, clientIp });
      return toSignedInResponse(signedIn, await this.describeEarlyAccess.execute(signedIn.account));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
