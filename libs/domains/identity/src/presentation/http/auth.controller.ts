import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ApiSessionTokenHeader,
  ClientIp,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { CheckEmail } from '../../application/check-email.js';
import { ResendVerificationCode } from '../../application/resend-verification-code.js';
import { SignIn } from '../../application/sign-in.js';
import { SignOut } from '../../application/sign-out.js';
import { SignUp } from '../../application/sign-up.js';
import { VerifySignUpCode } from '../../application/verify-sign-up-code.js';
import { toCodeSentResponse, toIdentityHttpError, toSignedInResponse } from './identity.mapper.js';
import {
  CODE_SENT_RESPONSE_OPENAPI,
  EMAIL_CHECK_OPENAPI,
  EMAIL_CHECK_RESPONSE_OPENAPI,
  emailCheckSchema,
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
  EmailCheckBody,
  EmailCheckResponse,
  ResendCodeBody,
  SignedInResponse,
  SignInBody,
  SignUpBody,
  VerifyCodeBody,
} from './identity.types.js';

@ApiTags('Auth')
@RuntimeRoute()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(CheckEmail) private readonly checkEmail: CheckEmail,
    @Inject(SignUp) private readonly signUp: SignUp,
    @Inject(ResendVerificationCode) private readonly resendCode: ResendVerificationCode,
    @Inject(VerifySignUpCode) private readonly verifyCode: VerifySignUpCode,
    @Inject(SignIn) private readonly signIn: SignIn,
    @Inject(SignOut) private readonly signOut: SignOut,
  ) {}

  @Post('email-check')
  @HttpCode(200)
  @ApiOperation({
    summary: '« Email first »: does an account exist for this address, and how can it sign in',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: EMAIL_CHECK_OPENAPI })
  @ApiResponse({ status: 200, schema: EMAIL_CHECK_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 429)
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
    summary: 'Sign up: creates the account and emails a 6-digit code',
    description:
      'The account cannot sign in until the code is verified. Signing up again before verifying replaces the attempt.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: SIGN_UP_OPENAPI })
  @ApiResponse({ status: 202, description: 'Code sent.', schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 429)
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
    summary: 'Send a new sign-up code',
    description:
      'At most one code per minute (`429` with `retryAfter`). Same answer for any address.',
  })
  @ApiBody({ schema: RESEND_CODE_OPENAPI })
  @ApiResponse({ status: 202, schema: CODE_SENT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 429)
  async resend(
    @Body(new ZodValidationPipe(resendCodeSchema)) body: ResendCodeBody,
  ): Promise<CodeSentResponse> {
    try {
      return toCodeSentResponse(await this.resendCode.execute(body));
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }

  @Post('sign-up/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Verify the sign-up code: the email is verified and the person signed in',
    description:
      '`INVALID_CODE` carries `details.remainingAttempts`; 3 wrong codes lock the address for 15 minutes (`TOO_MANY_ATTEMPTS`, `retryAfter`). `CODE_EXPIRED`: ask for a new code.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: VERIFY_CODE_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 429)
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
    summary: 'Sign in with email and password',
    description:
      '`INVALID_CREDENTIALS` carries `details.remainingAttempts`; 5 wrong passwords lock the address for 60 seconds (`TOO_MANY_ATTEMPTS`, `retryAfter`). `EMAIL_NOT_VERIFIED`: send a code and verify it.',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: SIGN_IN_OPENAPI })
  @ApiResponse({ status: 200, schema: SIGNED_IN_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 429)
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
  @ApiOperation({ summary: 'Sign out: revokes the session' })
  @ApiSessionTokenHeader()
  @ApiResponse({ status: 204, description: 'Session revoked.' })
  @ApiErrorResponses(401)
  async revoke(@SessionToken() sessionToken: string): Promise<void> {
    await this.signOut.execute({ sessionToken });
  }
}
