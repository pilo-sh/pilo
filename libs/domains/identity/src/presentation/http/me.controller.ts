import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { GetCurrentSession } from '../../application/get-current-session.js';
import { UpdateMyProfile } from '../../application/update-my-profile.js';
import {
  toAccountResponse,
  toCurrentSessionResponse,
  toIdentityHttpError,
} from './identity.mapper.js';
import {
  ACCOUNT_RESPONSE_OPENAPI,
  CURRENT_SESSION_RESPONSE_OPENAPI,
  UPDATE_PROFILE_OPENAPI,
  updateProfileSchema,
} from './identity.schemas.js';
import type {
  AccountResponse,
  CurrentSessionResponse,
  UpdateProfileBody,
} from './identity.types.js';

// Routes acting as the signed-in person: the API key authenticates the caller, the session
// token (X-Session-Token) the person.
@ApiTags('Account')
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller()
export class MeController {
  constructor(
    @Inject(GetCurrentSession) private readonly currentSession: GetCurrentSession,
    @Inject(UpdateMyProfile) private readonly updateProfile: UpdateMyProfile,
  ) {}

  @Get('auth/session')
  @ApiOperation({
    summary: '« Who is this session token, with which access »',
    description:
      'Checked on every request by the BFF. `SESSION_INVALID` when unknown, revoked or expired.',
  })
  @ApiResponse({ status: 200, schema: CURRENT_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async session(@SessionToken() sessionToken: string): Promise<CurrentSessionResponse> {
    try {
      return toCurrentSessionResponse(await this.currentSession.execute({ sessionToken }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in person’s account' })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async me(@SessionToken() sessionToken: string): Promise<AccountResponse> {
    try {
      return toAccountResponse((await this.currentSession.execute({ sessionToken })).account);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update the own profile (first name, avatar, locale)' })
  @ApiBody({ schema: UPDATE_PROFILE_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async update(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileBody,
  ): Promise<AccountResponse> {
    try {
      return toAccountResponse(await this.updateProfile.execute({ sessionToken, changes: body }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
