import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { DisableTwoFactor } from '../../application/disable-two-factor.js';
import { EnableTwoFactor } from '../../application/enable-two-factor.js';
import { RegenerateRecoveryCodes } from '../../application/regenerate-recovery-codes.js';
import { StartTwoFactorSetup } from '../../application/start-two-factor-setup.js';
import { IDENTITY_ERROR_CODES } from './identity.constants.js';
import { toIdentityHttpError, toSecondFactorProof } from './identity.mapper.js';
import {
  DISABLE_TWO_FACTOR_OPENAPI,
  disableTwoFactorSchema,
  ENABLE_TWO_FACTOR_OPENAPI,
  enableTwoFactorSchema,
  RECOVERY_CODES_RESPONSE_OPENAPI,
  REGENERATE_RECOVERY_CODES_OPENAPI,
  regenerateRecoveryCodesSchema,
  START_TWO_FACTOR_SETUP_OPENAPI,
  startTwoFactorSetupSchema,
  TWO_FACTOR_SETUP_RESPONSE_OPENAPI,
} from './identity.schemas.js';
import type {
  DisableTwoFactorBody,
  EnableTwoFactorBody,
  RecoveryCodesResponse,
  RegenerateRecoveryCodesBody,
  StartTwoFactorSetupBody,
  TwoFactorSetupResponse,
} from './identity.types.js';

// The signed-in person's two-factor authentication (#432): the API key authenticates the caller,
// the session token (X-Session-Token) the person. The session names the account, never the
// request.
@ApiTags('Account')
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller('me/two-factor')
export class TwoFactorController {
  constructor(
    @Inject(StartTwoFactorSetup) private readonly startSetup: StartTwoFactorSetup,
    @Inject(EnableTwoFactor) private readonly enableTwoFactor: EnableTwoFactor,
    @Inject(RegenerateRecoveryCodes) private readonly regenerateCodes: RegenerateRecoveryCodes,
    @Inject(DisableTwoFactor) private readonly disableTwoFactor: DisableTwoFactor,
  ) {}

  @Post('setup')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.startTwoFactorSetup',
    summary:
      'Start turning two-factor authentication on: a secret for an authenticator application',
    description:
      'An account with a password gives it: `currentPassword` (`CURRENT_PASSWORD_REQUIRED` 400 without it; `INVALID_CURRENT_PASSWORD` and `TOO_MANY_ATTEMPTS` as for the password change). An account that signs in with providers only has none: its session must come from a sign-in of the last 10 minutes, by any method (`session.recent` of `GET /v1/auth/session`), or the route answers `REAUTHENTICATION_REQUIRED` (403, `details.maxAgeSeconds`) and the person signs in again before retrying. Answers the secret and its `otpauth://` URL (TOTP: SHA-1, 6 digits, 30 seconds; issuer: the application’s name, label: the account’s address) to draw as a QR code on your side. Two-factor is **not** on yet: it is once a first code is given to `POST /v1/me/two-factor/enable`. Asking again replaces the pending secret. `TWO_FACTOR_ALREADY_ENABLED` (409): turn it off first.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: START_TWO_FACTOR_SETUP_OPENAPI })
  @ApiResponse({ status: 200, schema: TWO_FACTOR_SETUP_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.currentPasswordRequired],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [
      IDENTITY_ERROR_CODES.invalidCurrentPassword,
      IDENTITY_ERROR_CODES.reauthenticationRequired,
    ],
    409: [IDENTITY_ERROR_CODES.twoFactorAlreadyEnabled],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async setup(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(startTwoFactorSetupSchema)) body: StartTwoFactorSetupBody,
    @ClientIp() clientIp: string,
  ): Promise<TwoFactorSetupResponse> {
    try {
      return await this.startSetup.execute({
        sessionToken,
        clientIp,
        currentPassword: body.currentPassword,
      });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('enable')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.enableTwoFactor',
    summary: 'Turn two-factor authentication on with a first code',
    description:
      'Verifies a code of the authenticator application against the pending secret. Two-factor is then on: every sign-in of the account answers `TWO_FACTOR_REQUIRED` until its second step. Answers ten recovery codes, shown now only. The person’s other sessions end, the session used stays valid, and the account’s address is told by email. `INVALID_CODE` (400) carries `details.remainingAttempts`; 5 wrong codes lock the account’s two-factor checks for 15 minutes (`TOO_MANY_ATTEMPTS`, `retryAfter`). `TWO_FACTOR_SETUP_NOT_STARTED` (409): no setup is pending. `TWO_FACTOR_ALREADY_ENABLED` (409). Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: ENABLE_TWO_FACTOR_OPENAPI })
  @ApiResponse({ status: 200, schema: RECOVERY_CODES_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidCode],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [],
    409: [
      IDENTITY_ERROR_CODES.twoFactorAlreadyEnabled,
      IDENTITY_ERROR_CODES.twoFactorSetupNotStarted,
    ],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async enable(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(enableTwoFactorSchema)) body: EnableTwoFactorBody,
    @ClientIp() clientIp: string,
  ): Promise<RecoveryCodesResponse> {
    try {
      return {
        recoveryCodes: await this.enableTwoFactor.execute({ ...body, sessionToken, clientIp }),
      };
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('recovery-codes')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'account.regenerateRecoveryCodes',
    summary: 'Replace the recovery codes',
    description:
      'An account with a password gives it: `currentPassword` (`CURRENT_PASSWORD_REQUIRED` 400 without it; `INVALID_CURRENT_PASSWORD` and `TOO_MANY_ATTEMPTS` as for the password change). An account that signs in with providers only has none: its session must come from a sign-in of the last 10 minutes, by any method (`session.recent` of `GET /v1/auth/session`), or the route answers `REAUTHENTICATION_REQUIRED` (403, `details.maxAgeSeconds`) and the person signs in again before retrying. Answers ten new recovery codes, shown now only; the previous ones stop working. `TWO_FACTOR_NOT_ENABLED` (409).',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: REGENERATE_RECOVERY_CODES_OPENAPI })
  @ApiResponse({ status: 200, schema: RECOVERY_CODES_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.currentPasswordRequired],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [
      IDENTITY_ERROR_CODES.invalidCurrentPassword,
      IDENTITY_ERROR_CODES.reauthenticationRequired,
    ],
    409: [IDENTITY_ERROR_CODES.twoFactorNotEnabled],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async regenerate(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(regenerateRecoveryCodesSchema)) body: RegenerateRecoveryCodesBody,
    @ClientIp() clientIp: string,
  ): Promise<RecoveryCodesResponse> {
    try {
      return {
        recoveryCodes: await this.regenerateCodes.execute({
          sessionToken,
          clientIp,
          currentPassword: body.currentPassword,
        }),
      };
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('disable')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'account.disableTwoFactor',
    summary: 'Turn two-factor authentication off',
    description:
      'An account with a password gives it: `currentPassword` (`CURRENT_PASSWORD_REQUIRED` 400 without it; `INVALID_CURRENT_PASSWORD` and `TOO_MANY_ATTEMPTS` as for the password change). An account that signs in with providers only has none: its session must come from a sign-in of the last 10 minutes, by any method (`session.recent` of `GET /v1/auth/session`), or the route answers `REAUTHENTICATION_REQUIRED` (403, `details.maxAgeSeconds`) and the person signs in again before retrying. It also needs the second factor: either `code` (the authenticator application’s) or `recoveryCode`. The secret and the recovery codes are removed and the account signs in with its first step alone. The person’s other sessions end, the session used stays valid, and the account’s address is told by email. `INVALID_CODE` (400) carries `details.remainingAttempts`; 5 wrong codes lock the account’s two-factor checks for 15 minutes (`TOO_MANY_ATTEMPTS`, `retryAfter`). `TWO_FACTOR_NOT_ENABLED` (409). Counted per visitor address (`429` with `retryAfter`).',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: DISABLE_TWO_FACTOR_OPENAPI })
  @ApiResponse({ status: 204, description: 'Two-factor authentication is off.' })
  @ApiErrorCodes({
    400: [
      IDENTITY_ERROR_CODES.invalidCode,
      IDENTITY_ERROR_CODES.invalidRequest,
      IDENTITY_ERROR_CODES.currentPasswordRequired,
    ],
    401: [IDENTITY_ERROR_CODES.sessionInvalid],
    403: [
      IDENTITY_ERROR_CODES.invalidCurrentPassword,
      IDENTITY_ERROR_CODES.reauthenticationRequired,
    ],
    409: [IDENTITY_ERROR_CODES.twoFactorNotEnabled],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async disable(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(disableTwoFactorSchema)) body: DisableTwoFactorBody,
    @ClientIp() clientIp: string,
  ): Promise<void> {
    try {
      await this.disableTwoFactor.execute({
        sessionToken,
        clientIp,
        currentPassword: body.currentPassword,
        ...toSecondFactorProof(body),
      });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
