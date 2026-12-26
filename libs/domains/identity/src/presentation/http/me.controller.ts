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
  Req,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IMAGE_CONTENT_TYPES, imageBytesOf } from '@pilo/images';
import type { Request } from 'express';
import {
  ApiClientIpHeader,
  ApiSessionTokenHeader,
  ClientIp,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
} from '@pilo/http';
import { CancelEmailChange } from '../../application/cancel-email-change.js';
import { ChangeMyAvatar } from '../../application/change-account-avatar.js';
import { ChangeMyPassword } from '../../application/change-my-password.js';
import { DeleteMyAccount } from '../../application/delete-my-account.js';
import { DescribeEarlyAccess } from '../../application/describe-early-access.js';
import { GetCurrentSession } from '../../application/get-current-session.js';
import { ResendEmailChangeCode } from '../../application/resend-email-change-code.js';
import { StartEmailChange } from '../../application/start-email-change.js';
import { UpdateMyProfile } from '../../application/update-my-profile.js';
import { VerifyEmailChange } from '../../application/verify-email-change.js';
import { MySessions } from '../../application/my-sessions.js';
import {
  toAccountResponse,
  toCodeSentResponse,
  toCurrentSessionResponse,
  toMySessionsResponse,
  toIdentityHttpError,
} from './identity.mapper.js';
import {
  ACCOUNT_RESPONSE_OPENAPI,
  AVATAR_UPLOAD_OPENAPI,
  CHANGE_PASSWORD_OPENAPI,
  changePasswordSchema,
  CODE_SENT_RESPONSE_OPENAPI,
  CURRENT_SESSION_RESPONSE_OPENAPI,
  MY_SESSIONS_RESPONSE_OPENAPI,
  DELETE_MY_ACCOUNT_OPENAPI,
  deleteMyAccountSchema,
  START_EMAIL_CHANGE_OPENAPI,
  startEmailChangeSchema,
  UPDATE_PROFILE_OPENAPI,
  updateProfileSchema,
  VERIFY_EMAIL_CHANGE_OPENAPI,
  verifyEmailChangeSchema,
} from './identity.schemas.js';
import type {
  AccountResponse,
  ChangePasswordBody,
  CodeSentResponse,
  CurrentSessionResponse,
  MySessionsResponse,
  DeleteMyAccountBody,
  StartEmailChangeBody,
  UpdateProfileBody,
  VerifyEmailChangeBody,
} from './identity.types.js';
import { IDENTITY_ERROR_CODES } from './identity.constants.js';

// Routes acting as the signed-in person: the API key authenticates the caller, the session
// token (X-Session-Token) the person.
// Each route names its section: the session belongs with the other auth routes (#395).
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller()
export class MeController {
  constructor(
    @Inject(GetCurrentSession) private readonly currentSession: GetCurrentSession,
    @Inject(UpdateMyProfile) private readonly updateProfile: UpdateMyProfile,
    @Inject(ChangeMyAvatar) private readonly changeAvatar: ChangeMyAvatar,
    @Inject(ChangeMyPassword) private readonly changeMyPassword: ChangeMyPassword,
    @Inject(StartEmailChange) private readonly startEmailChange: StartEmailChange,
    @Inject(ResendEmailChangeCode) private readonly resendEmailChange: ResendEmailChangeCode,
    @Inject(VerifyEmailChange) private readonly verifyEmailChange: VerifyEmailChange,
    @Inject(CancelEmailChange) private readonly cancelEmailChange: CancelEmailChange,
    @Inject(DeleteMyAccount) private readonly deleteMyAccount: DeleteMyAccount,
    @Inject(MySessions) private readonly mySessions: MySessions,
    @Inject(DescribeEarlyAccess) private readonly describeEarlyAccess: DescribeEarlyAccess,
  ) {}

  @ApiTags('Auth')
  @Get('auth/session')
  @ApiOperation({
    operationId: 'auth.getSession',
    summary: '« Who is this session token, with which access »',
    description:
      'Checked on every request by the BFF. `SESSION_INVALID` when unknown, revoked or expired. `account.earlyAccess` is read again at each call.',
  })
  @ApiResponse({ status: 200, schema: CURRENT_SESSION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async session(@SessionToken() sessionToken: string): Promise<CurrentSessionResponse> {
    try {
      const current = await this.currentSession.execute({ sessionToken });
      return toCurrentSessionResponse(
        current,
        await this.describeEarlyAccess.execute(current.account),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Get('me')
  @ApiOperation({ operationId: 'account.get', summary: 'The signed-in person’s account' })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async me(@SessionToken() sessionToken: string): Promise<AccountResponse> {
    try {
      return toAccountResponse((await this.currentSession.execute({ sessionToken })).account);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Patch('me')
  @ApiOperation({
    operationId: 'account.update',
    summary: 'Update the own profile (first name, avatar, locale)',
  })
  @ApiBody({ schema: UPDATE_PROFILE_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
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

  @ApiTags('Account')
  @Put('me/avatar')
  @ApiOperation({
    operationId: 'account.uploadAvatar',
    summary: 'Upload the own photo',
    description:
      'The body is the image itself: PNG, JPEG or WebP, recognized by its bytes, 256 KB at most (`PAYLOAD_TOO_LARGE`); SVG and every other format answer `IMAGE_FORMAT_UNSUPPORTED`. Its metadata (EXIF, a phone photo’s position included) is removed. Pilo serves it publicly at the new `avatarUrl`, a path of this API that changes at each upload (ADR-027). It replaces any address, a sign-in provider’s included.',
  })
  @ApiConsumes(...IMAGE_CONTENT_TYPES)
  @ApiBody({ schema: AVATAR_UPLOAD_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
    413: [IDENTITY_ERROR_CODES.payloadTooLarge],
    422: [IDENTITY_ERROR_CODES.imageFormatUnsupported],
  })
  async uploadAvatar(
    @SessionToken() sessionToken: string,
    @Req() request: Request,
  ): Promise<AccountResponse> {
    try {
      return toAccountResponse(
        await this.changeAvatar.upload({ sessionToken, bytes: imageBytesOf(request.body) }),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Delete('me/avatar')
  @ApiOperation({
    operationId: 'account.removeAvatar',
    summary: 'Remove the own photo, whatever its source',
  })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async removeAvatar(@SessionToken() sessionToken: string): Promise<AccountResponse> {
    try {
      return toAccountResponse(await this.changeAvatar.remove(sessionToken));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Put('me/password')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.changePassword',
    summary: 'Change the own password',
    description:
      'Needs the current password. The person’s other sessions end; the session used stays valid, and the account’s address is told by email. `INVALID_CURRENT_PASSWORD` (403) carries `details.remainingAttempts`; 5 wrong passwords lock the account’s password checks for 60 seconds (`TOO_MANY_ATTEMPTS`, `retryAfter`). `PASSWORD_NOT_SET` (409): the account signs in with a provider only and sets a password with a password reset.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: CHANGE_PASSWORD_OPENAPI })
  @ApiResponse({ status: 204, description: 'Password changed.' })
  @ApiErrorCodes({
    400: [],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.invalidCurrentPassword],
    409: [IDENTITY_ERROR_CODES.passwordNotSet],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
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

  @ApiTags('Account')
  @Post('me/email-change')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'account.startEmailChange',
    summary: 'Ask to change the own email address: emails a 6-digit code to the new one',
    description:
      'Needs the current password (`INVALID_CURRENT_PASSWORD`, `TOO_MANY_ATTEMPTS` and `PASSWORD_NOT_SET` as for the password change). The account keeps its address and answers `pendingEmail` until the code is verified. One pending change per account: asking again replaces it, and the code sent before no longer works. At most one code per minute and per account (`429` with `retryAfter`). `EMAIL_ALREADY_USED` (409): a verified account holds the address, as a sign-up would say; `INVALID_REQUEST` when the address is the account’s own.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: START_EMAIL_CHANGE_OPENAPI })
  @ApiResponse({ status: 202, description: 'Code sent.', schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.invalidCurrentPassword],
    409: [IDENTITY_ERROR_CODES.emailAlreadyUsed, IDENTITY_ERROR_CODES.passwordNotSet],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async askForEmailChange(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(startEmailChangeSchema)) body: StartEmailChangeBody,
    @ClientIp() clientIp: string,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(
        await this.startEmailChange.execute({ ...body, sessionToken, clientIp }),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Post('me/email-change/code')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'account.resendEmailChangeCode',
    summary: 'Send a new code for the pending email change',
    description:
      'The previous code no longer works. At most one code per minute and per account (`429` with `retryAfter`). `EMAIL_CHANGE_NOT_PENDING` (409) when no change is pending; `EMAIL_ALREADY_USED` (409) when another account took the address meanwhile: the pending change is then cancelled.',
  })
  @ApiClientIpHeader()
  @ApiResponse({ status: 202, description: 'Code sent.', schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
    409: [IDENTITY_ERROR_CODES.emailAlreadyUsed, IDENTITY_ERROR_CODES.emailChangeNotPending],
    429: [],
  })
  async resendEmailChangeCode(
    @SessionToken() sessionToken: string,
    @ClientIp() clientIp: string,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(await this.resendEmailChange.execute({ sessionToken, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Post('me/email-change/verify')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.verifyEmailChange',
    summary: 'Verify the code of the pending email change: the address changes',
    description:
      'The account’s `email` becomes the new address, still verified, and `pendingEmail` is null again. The person’s other sessions end, the session used stays valid, and the previous address is told by email. `INVALID_CODE` carries `details.remainingAttempts`; 3 wrong codes lock the account’s verification for 15 minutes (`TOO_MANY_ATTEMPTS`, `retryAfter`). `CODE_EXPIRED`: ask for a new code. `EMAIL_CHANGE_NOT_PENDING` (409) when no change is pending; `EMAIL_ALREADY_USED` (409) when another account took the address meanwhile: the pending change is then cancelled.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: VERIFY_EMAIL_CHANGE_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCOUNT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.codeExpired, IDENTITY_ERROR_CODES.invalidCode],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
    409: [IDENTITY_ERROR_CODES.emailAlreadyUsed, IDENTITY_ERROR_CODES.emailChangeNotPending],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async confirmEmailChange(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(verifyEmailChangeSchema)) body: VerifyEmailChangeBody,
    @ClientIp() clientIp: string,
  ): Promise<AccountResponse> {
    try {
      return toAccountResponse(
        await this.verifyEmailChange.execute({ ...body, sessionToken, clientIp }),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Get('me/sessions')
  @ApiOperation({
    operationId: 'account.listSessions',
    summary: 'The signed-in person’s open sessions',
    description:
      'Newest first, the session of this request marked `current`. Each gives its approximate network and device, never its token nor the full address (ADR-028 § 4).',
  })
  @ApiResponse({ status: 200, schema: MY_SESSIONS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async sessions(@SessionToken() sessionToken: string): Promise<MySessionsResponse> {
    try {
      return toMySessionsResponse(await this.mySessions.list({ sessionToken }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Delete('me/sessions/:sessionId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.revokeSession',
    summary: 'End one of the person’s sessions',
    description:
      'Ends a session of the signed-in person, the current one included. Its holder is signed out at its next request, and the application’s endpoints receive `session.revoked` with the reason `revoked`. Another person’s session answers 404 exactly like an unknown one.',
  })
  @ApiResponse({ status: 204, description: 'Ended.' })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
    404: [IDENTITY_ERROR_CODES.sessionNotFound],
  })
  async revokeSession(
    @SessionToken() sessionToken: string,
    @Param('sessionId') sessionId: string,
  ): Promise<void> {
    try {
      await this.mySessions.revoke({ sessionToken, sessionId });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Post('me/sessions/revoke-others')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.revokeOtherSessions',
    summary: 'End every other session of the person',
    description:
      'Keeps the session of this request. The application’s endpoints receive `session.revoked` with the reason `revoked`. Succeeds as well when there is no other session.',
  })
  @ApiResponse({ status: 204, description: 'The other sessions are ended.' })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async revokeOtherSessions(@SessionToken() sessionToken: string): Promise<void> {
    try {
      await this.mySessions.revokeOthers({ sessionToken });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Delete('me/email-change')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.cancelEmailChange',
    summary: 'Cancel the pending email change',
    description:
      'The code sent no longer works and `pendingEmail` is null again. Succeeds as well when no change is pending.',
  })
  @ApiResponse({ status: 204, description: 'No change is pending.' })
  @ApiErrorCodes({
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async abandonEmailChange(@SessionToken() sessionToken: string): Promise<void> {
    try {
      await this.cancelEmailChange.execute({ sessionToken });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @ApiTags('Account')
  @Post('me/deletion')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.delete',
    summary: 'Delete the own account',
    description:
      'Needs the current password (`INVALID_CURRENT_PASSWORD`, `TOO_MANY_ATTEMPTS` and `PASSWORD_NOT_SET` as for the password change). Deletes the account, its sessions and sign-in methods: its address can sign up again. Its PERSONAL organization is deleted (`organization.deleted`), it leaves the other organizations (`member.removed`, with the person as actor) and its pending access requests are cancelled. Nothing else is cascaded: refused with 409 `ACCOUNT_OWNS_ORGANIZATIONS` while the account owns a TEAM organization, and 409 `ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS` while one of its organizations has a running paid subscription; `details.organizations` lists the organizations that block (`id`, `kind`, `name`, null for a PERSONAL one).',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: DELETE_MY_ACCOUNT_OPENAPI })
  @ApiResponse({ status: 204, description: 'Account deleted.' })
  @ApiErrorCodes({
    400: [],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [IDENTITY_ERROR_CODES.invalidCurrentPassword],
    409: [
      IDENTITY_ERROR_CODES.accountHasActiveSubscriptions,
      IDENTITY_ERROR_CODES.accountOwnsOrganizations,
      IDENTITY_ERROR_CODES.passwordNotSet,
    ],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async deleteAccount(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(deleteMyAccountSchema)) body: DeleteMyAccountBody,
    @ClientIp() clientIp: string,
  ): Promise<void> {
    try {
      await this.deleteMyAccount.execute({ ...body, sessionToken, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
