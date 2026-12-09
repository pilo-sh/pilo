import { Body, Controller, Get, HttpCode, Inject, Patch, Put } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ApiSessionTokenHeader,
  ClientIp,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo/http';
import { ChangeMyPassword } from '../../application/change-my-password.js';
import { GetCurrentSession } from '../../application/get-current-session.js';
import { UpdateMyProfile } from '../../application/update-my-profile.js';
import {
  toAccountResponse,
  toCurrentSessionResponse,
  toIdentityHttpError,
} from './identity.mapper.js';
import {
  ACCOUNT_RESPONSE_OPENAPI,
  CHANGE_PASSWORD_OPENAPI,
  changePasswordSchema,
  CURRENT_SESSION_RESPONSE_OPENAPI,
  UPDATE_PROFILE_OPENAPI,
  updateProfileSchema,
} from './identity.schemas.js';
import type {
  AccountResponse,
  ChangePasswordBody,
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
    @Inject(ChangeMyPassword) private readonly changeMyPassword: ChangeMyPassword,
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

  @Put('me/password')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Change the own password',
    description:
      'Needs the current password. The person’s other sessions end; the session used stays valid, and the account’s address is told by email. `INVALID_CURRENT_PASSWORD` (403) carries `details.remainingAttempts`; 5 wrong passwords lock the account’s password checks for 60 seconds (`TOO_MANY_ATTEMPTS`, `retryAfter`). `PASSWORD_NOT_SET` (409): the account signs in with a provider only and sets a password with a password reset.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: CHANGE_PASSWORD_OPENAPI })
  @ApiResponse({ status: 204, description: 'Password changed.' })
  @ApiErrorResponses(400, 401, 403, 409, 429)
  async changePassword(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordBody,
    @ClientIp() clientIp: string,
  ): Promise<void> {
    try {
      await this.changeMyPassword.execute({ ...body, sessionToken, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
