import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { CheckEmail } from '../../application/check-email.js';
import { CompletePasswordReset } from '../../application/complete-password-reset.js';
import { InspectPasswordReset } from '../../application/inspect-password-reset.js';
import { RequestPasswordReset } from '../../application/request-password-reset.js';
import { ResendVerificationCode } from '../../application/resend-verification-code.js';
import { SignIn } from '../../application/sign-in.js';
import { SignOut } from '../../application/sign-out.js';
import { SignUp } from '../../application/sign-up.js';
import { VerifySignUpCode } from '../../application/verify-sign-up-code.js';
import {
  toCodeSentResponse,
  toIdentityHttpError,
  toPasswordResetInspectionResponse,
  toSignedInResponse,
} from './identity.mapper.js';
import {
  CODE_SENT_RESPONSE_OPENAPI,
  COMPLETE_PASSWORD_RESET_OPENAPI,
  completePasswordResetSchema,
  EMAIL_CHECK_OPENAPI,
  EMAIL_CHECK_RESPONSE_OPENAPI,
  emailCheckSchema,
  INSPECT_PASSWORD_RESET_OPENAPI,
  inspectPasswordResetSchema,
  PASSWORD_RESET_INSPECTION_RESPONSE_OPENAPI,
  REQUEST_PASSWORD_RESET_OPENAPI,
  requestPasswordResetSchema,
  RESEND_CODE_OPENAPI,
  resendCodeSchema,
  SIGN_IN_OPENAPI,
  SIGN_UP_OPENAPI,
  SIGNED_IN_RESPONSE_OPENAPI,
  signInSchema,
  signUpSchema,
  VERIFY_CODE_OPENAPI,
  verifyCodeSchema,
} from './identity.schemas.js';
import type {
  CodeSentResponse,
  CompletePasswordResetBody,
  EmailCheckBody,
  EmailCheckResponse,
  InspectPasswordResetBody,
  PasswordResetInspectionResponse,
  RequestPasswordResetBody,
  ResendCodeBody,
  SignedInResponse,
  SignInBody,
  SignUpBody,
  VerifyCodeBody,
} from './identity.types.js';
import { IDENTITY_ERROR_CODES } from './identity.constants.js';

@ApiTags('Auth')
@RuntimeRoute(RUNTIME_AREAS.authFlows)
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(CheckEmail) private readonly checkEmail: CheckEmail,
    @Inject(SignUp) private readonly signUp: SignUp,
    @Inject(ResendVerificationCode) private readonly resendCode: ResendVerificationCode,
    @Inject(VerifySignUpCode) private readonly verifyCode: VerifySignUpCode,
    @Inject(SignIn) private readonly signIn: SignIn,
    @Inject(SignOut) private readonly signOut: SignOut,
    @Inject(RequestPasswordReset) private readonly requestReset: RequestPasswordReset,
    @Inject(InspectPasswordReset) private readonly inspectReset: InspectPasswordReset,
    @Inject(CompletePasswordReset) private readonly completeReset: CompletePasswordReset,
  ) {}

  @Post('email-check')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.checkEmail',
    summary: '« Email first »: does an account exist for this address, and how can it sign in',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: EMAIL_CHECK_OPENAPI })
  @ApiResponse({ status: 200, schema: EMAIL_CHECK_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    429: [],
  })
  async emailCheck(
    @Body(new ZodValidationPipe(emailCheckSchema)) body: EmailCheckBody,
    @ClientIp() clientIp: string,
  ): Promise<EmailCheckResponse> {
    try {
      return await this.checkEmail.execute({ ...body, clientIp });
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-up')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'auth.signUp',
    summary: 'Sign up: creates the account and emails a 6-digit code',
    description:
      'The account cannot sign in until the code is verified. Signing up again before verifying replaces the attempt.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: SIGN_UP_OPENAPI })
  @ApiResponse({ status: 202, description: 'Code sent.', schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    409: [IDENTITY_ERROR_CODES.accountAlreadyExists],
    429: [],
  })
  async register(
    @Body(new ZodValidationPipe(signUpSchema)) body: SignUpBody,
    @ClientIp() clientIp: string,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(await this.signUp.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-up/code')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'auth.resendSignUpCode',
    summary: 'Send a new sign-up code',
    description:
      'At most one code per minute (`429` with `retryAfter`). Same answer for any address.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: RESEND_CODE_OPENAPI })
  @ApiResponse({ status: 202, schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    429: [],
  })
  async resend(
    @Body(new ZodValidationPipe(resendCodeSchema)) body: ResendCodeBody,
    @ClientIp() clientIp: string,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(await this.resendCode.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-up/verify')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.verifySignUp',
    summary: 'Verify the sign-up code: the email is verified and the person signed in',
    description:
      '`INVALID_CODE` carries `details.remainingAttempts`; 3 wrong codes lock the address for 15 minutes (`TOO_MANY_ATTEMPTS`, `retryAfter`). `CODE_EXPIRED`: ask for a new code.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: VERIFY_CODE_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [
      IDENTITY_ERROR_CODES.codeExpired,
      IDENTITY_ERROR_CODES.invalidCode,
      IDENTITY_ERROR_CODES.invalidRequest,
    ],
    401: [],
    403: [IDENTITY_ERROR_CODES.accountSuspended],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async verify(
    @Body(new ZodValidationPipe(verifyCodeSchema)) body: VerifyCodeBody,
    @ClientIp() clientIp: string,
  ): Promise<SignedInResponse> {
    try {
      return toSignedInResponse(await this.verifyCode.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-in')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.signIn',
    summary: 'Sign in with email and password',
    description:
      '`INVALID_CREDENTIALS` carries `details.remainingAttempts`; 5 wrong passwords lock the address for 60 seconds (`TOO_MANY_ATTEMPTS`, `retryAfter`). `EMAIL_NOT_VERIFIED`: send a code and verify it.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: SIGN_IN_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [IDENTITY_ERROR_CODES.invalidCredentials],
    403: [IDENTITY_ERROR_CODES.accountSuspended, IDENTITY_ERROR_CODES.emailNotVerified],
    429: [IDENTITY_ERROR_CODES.tooManyAttempts],
  })
  async authenticate(
    @Body(new ZodValidationPipe(signInSchema)) body: SignInBody,
    @ClientIp() clientIp: string,
  ): Promise<SignedInResponse> {
    try {
      return toSignedInResponse(await this.signIn.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-out')
  @HttpCode(204)
  @ApiOperation({ operationId: 'auth.signOut', summary: 'Sign out: revokes the session' })
  @ApiSessionTokenHeader()
  @ApiResponse({ status: 204, description: 'Session revoked.' })
  @ApiErrorCodes({
    401: [],
    403: [],
  })
  async revoke(@SessionToken() sessionToken: string): Promise<void> {
    await this.signOut.execute({ sessionToken });
  }

  @Post('password-reset')
  @HttpCode(202)
  @ApiOperation({
    operationId: 'auth.requestPasswordReset',
    summary: 'Ask for a password reset link',
    description:
      'Same answer whether the account exists or not; only verified accounts receive the email. At most one per minute and per address. `PASSWORD_RESET_NOT_CONFIGURED` until the instance sets its link template.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: REQUEST_PASSWORD_RESET_OPENAPI })
  @ApiResponse({ status: 202, schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    422: [IDENTITY_ERROR_CODES.passwordResetNotConfigured],
    429: [],
  })
  async askForReset(
    @Body(new ZodValidationPipe(requestPasswordResetSchema)) body: RequestPasswordResetBody,
    @ClientIp() clientIp: string,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(await this.requestReset.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('password-reset/inspect')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.inspectPasswordReset',
    summary: 'Check a reset link before asking for the new password',
    description:
      '`RESET_TOKEN_INVALID` when the link is unknown, used or expired. The token travels in the body, never in a URL.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: INSPECT_PASSWORD_RESET_OPENAPI })
  @ApiResponse({ status: 200, schema: PASSWORD_RESET_INSPECTION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.resetTokenInvalid],
    401: [],
    403: [],
    429: [],
  })
  async inspect(
    @Body(new ZodValidationPipe(inspectPasswordResetSchema)) body: InspectPasswordResetBody,
    @ClientIp() clientIp: string,
  ): Promise<PasswordResetInspectionResponse> {
    try {
      return toPasswordResetInspectionResponse(
        await this.inspectReset.execute({ ...body, clientIp }),
      );
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('password-reset/complete')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'auth.completePasswordReset',
    summary: 'Set the new password',
    description:
      'Revokes every session of the account (the other devices are signed out), clears the sign-in lockout, and signs this device in.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: COMPLETE_PASSWORD_RESET_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [IDENTITY_ERROR_CODES.resetTokenInvalid],
    401: [],
    403: [],
    429: [],
  })
  async complete(
    @Body(new ZodValidationPipe(completePasswordResetSchema)) body: CompletePasswordResetBody,
    @ClientIp() clientIp: string,
  ): Promise<SignedInResponse> {
    try {
      return toSignedInResponse(await this.completeReset.execute({ ...body, clientIp }));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
