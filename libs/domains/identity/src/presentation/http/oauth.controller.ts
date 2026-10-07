import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ClientIp,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { CompleteOAuth } from '../../application/complete-oauth.js';
import { ListSignInProviders } from '../../application/list-sign-in-providers.js';
import { StartOAuth } from '../../application/start-oauth.js';
import { toIdentityHttpError, toSignedInResponse } from './identity.mapper.js';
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

// OAuth sign-in through the caller's front: Platform gives the provider URL, the front's
// callback page receives the code and hands it back here.
@ApiTags('Auth')
@RuntimeRoute(RUNTIME_AREAS.authFlows)
@Controller('auth/oauth')
export class OAuthController {
  constructor(
    @Inject(StartOAuth) private readonly startOAuth: StartOAuth,
    @Inject(CompleteOAuth) private readonly completeOAuth: CompleteOAuth,
    @Inject(ListSignInProviders) private readonly listProviders: ListSignInProviders,
  ) {}

  @Get('providers')
  @ApiOperation({ summary: 'The OAuth providers to show on the sign-in page (enabled ones)' })
  @ApiResponse({ status: 200, schema: SIGN_IN_PROVIDER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async providers(): Promise<SignInProviderListResponse> {
    return { items: await this.listProviders.execute() };
  }

  @Post(':provider/start')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Start an OAuth sign-in: the provider URL to redirect the browser to',
    description:
      'Bind the returned `state` to the browser (e.g. in a cookie) and check it when the provider comes back to your callback page.',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiBody({ schema: START_OAUTH_OPENAPI })
  @ApiResponse({ status: 200, schema: OAUTH_START_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 422)
  async start(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(startOAuthSchema)) body: StartOAuthBody,
  ): Promise<OAuthStartResponse> {
    try {
      return await this.startOAuth.execute({ provider, locale: body.locale });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post(':provider/callback')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Finish an OAuth sign-in with what the provider put on your callback page',
    description:
      'Signs the person in, creating the account the first time (verified email, instance sign-up access). `OAUTH_DENIED`: cancelled at the provider. `EMAIL_ALREADY_USED`: the address belongs to an account that signs in with its email. `OAUTH_STATE_INVALID`: unknown, used or expired attempt.',
  })
  @ApiParam({ name: 'provider', type: String, example: 'github' })
  @ApiClientIpHeader()
  @ApiBody({ schema: COMPLETE_OAUTH_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 409, 422, 429, 502)
  async callback(
    @Param('provider', new ZodValidationPipe(oauthProviderParamSchema))
    provider: OAuthProviderParam,
    @Body(new ZodValidationPipe(completeOAuthSchema)) body: CompleteOAuthBody,
    @ClientIp() clientIp: string,
  ): Promise<SignedInResponse> {
    try {
      return toSignedInResponse(await this.completeOAuth.execute({ provider, ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
