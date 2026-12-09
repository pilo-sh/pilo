import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  ADMIN_ACCOUNT_LOCAL,
  AdminPublicRoute,
  AdminSessionRoute,
  ApiErrorResponses,
  InstanceLevel,
  type AuditTrail,
  AuditTrailOf,
  ZodValidationPipe,
} from '@pilo/http';
import type { AuthenticatedAdmin, OpenedAdminSession } from '../../application/admins.types.js';
import { ChangeOwnPassword } from '../../application/change-own-password.js';
import { CompleteSetup } from '../../application/complete-setup.js';
import { GetSetupStatus } from '../../application/get-setup-status.js';
import { ListOwnApplications } from '../../application/list-own-applications.js';
import { ExchangeSignInToken } from '../../application/exchange-sign-in-token.js';
import { SignInAdmin } from '../../application/sign-in-admin.js';
import { SignOutAdmin } from '../../application/sign-out-admin.js';
import { normalizeAdminEmail } from '../../domain/admin.js';
import { ADMIN_AUDIT_EVENTS } from './admins.constants.js';
import {
  toAdminMeResponse,
  toAdminSessionResponse,
  toAdminsHttpError,
  toAuthenticatedAdmin,
} from './admins.mapper.js';
import {
  ADMIN_ME_RESPONSE_OPENAPI,
  ADMIN_SESSION_RESPONSE_OPENAPI,
  CHANGE_OWN_PASSWORD_OPENAPI,
  changeOwnPasswordSchema,
  COMPLETE_SETUP_OPENAPI,
  EXCHANGE_SIGN_IN_TOKEN_OPENAPI,
  exchangeSignInTokenSchema,
  completeSetupSchema,
  SETUP_STATUS_RESPONSE_OPENAPI,
  SIGN_IN_OPENAPI,
  signInSchema,
} from './admins.schemas.js';
import type {
  AdminMeResponse,
  AdminSessionResponse,
  ChangeOwnPasswordBody,
  CompleteSetupBody,
  ExchangeSignInTokenBody,
  SetupStatusResponse,
  SignInBody,
} from './admins.types.js';
import {
  adminSessionTokenOf,
  clearAdminSessionCookie,
  setAdminSessionCookie,
} from './session-cookie.js';

// The console's sign-in, first run and session (ADR-015 § 4), on the console's host only. The
// session token travels in an HttpOnly cookie; the CSRF token in the body, for the console's
// script to send back. The first run and everything about a password are the instance's own
// admins': instance-level, so absent from an operated instance, whose people sign in with a
// one-time token of the operator (ADR-022 § 8).
@ApiTags('Admin · Console session')
@Controller('admin')
export class AdminSessionController {
  constructor(
    @Inject(GetSetupStatus) private readonly setupStatus: GetSetupStatus,
    @Inject(CompleteSetup) private readonly completeSetup: CompleteSetup,
    @Inject(SignInAdmin) private readonly signIn: SignInAdmin,
    @Inject(ExchangeSignInToken) private readonly exchangeToken: ExchangeSignInToken,
    @Inject(SignOutAdmin) private readonly signOut: SignOutAdmin,
    @Inject(ChangeOwnPassword) private readonly changePassword: ChangeOwnPassword,
    @Inject(ListOwnApplications) private readonly ownApplications: ListOwnApplications,
  ) {}

  @Get('setup')
  @AdminPublicRoute()
  @InstanceLevel()
  @ApiOperation({ summary: 'Whether the instance still needs its first admin' })
  @ApiResponse({ status: 200, schema: SETUP_STATUS_RESPONSE_OPENAPI })
  getSetup(): Promise<SetupStatusResponse> {
    return this.setupStatus.execute();
  }

  @Post('setup')
  @HttpCode(201)
  @AdminPublicRoute()
  @InstanceLevel()
  @ApiOperation({
    summary: 'Create the owner account with the setup token, and sign it in',
    description: "Only while the instance has no admin. The token is written to the API's logs.",
  })
  @ApiBody({ schema: COMPLETE_SETUP_OPENAPI })
  @ApiResponse({ status: 201, schema: ADMIN_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409, 429)
  async setup(
    @Body(new ZodValidationPipe(completeSetupSchema)) body: CompleteSetupBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<AdminSessionResponse> {
    audit.event(ADMIN_AUDIT_EVENTS.setupCompleted);
    audit.details({ email: normalizeAdminEmail(body.email) });
    try {
      return this.opened(
        await this.completeSetup.execute({ ...body, clientIp: clientIpOf(request) }),
        response,
      );
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Post('session')
  @HttpCode(201)
  @AdminPublicRoute()
  @InstanceLevel()
  @ApiOperation({ summary: 'Sign in to the console with an email and a password' })
  @ApiBody({ schema: SIGN_IN_OPENAPI })
  @ApiResponse({ status: 201, schema: ADMIN_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 429)
  async createSession(
    @Body(new ZodValidationPipe(signInSchema)) body: SignInBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<AdminSessionResponse> {
    audit.details({ email: normalizeAdminEmail(body.email) });
    try {
      const opened = await this.signIn.execute({ ...body, clientIp: clientIpOf(request) });
      audit.event(ADMIN_AUDIT_EVENTS.signedIn);
      return this.opened(opened, response);
    } catch (error) {
      audit.event(ADMIN_AUDIT_EVENTS.signInFailed);
      throw toAdminsHttpError(error);
    }
  }

  @Post('session/exchange')
  @HttpCode(201)
  @AdminPublicRoute()
  @ApiOperation({
    summary: 'Sign in with a one-time token an operator opened',
    description:
      'The token comes from the operator API (`POST /v1/operator/principals/{externalId}/sessions`, docs/DEPLOY.md → Operator API), is spent at once and expires within a minute.',
  })
  @ApiBody({ schema: EXCHANGE_SIGN_IN_TOKEN_OPENAPI })
  @ApiResponse({ status: 201, schema: ADMIN_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 429)
  async exchangeSession(
    @Body(new ZodValidationPipe(exchangeSignInTokenSchema)) body: ExchangeSignInTokenBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<AdminSessionResponse> {
    audit.details({ method: 'sign-in-token' });
    try {
      const opened = await this.exchangeToken.execute({
        token: body.token,
        clientIp: clientIpOf(request),
      });
      audit.event(ADMIN_AUDIT_EVENTS.signedIn);
      return this.opened(opened, response);
    } catch (error) {
      audit.event(ADMIN_AUDIT_EVENTS.signInFailed);
      throw toAdminsHttpError(error);
    }
  }

  @Get('session')
  @AdminSessionRoute()
  @ApiOperation({
    summary: 'The signed-in person, and the CSRF token of their session',
    description: 'Without a role: theirs is per application (`GET /v1/admin/me`).',
  })
  @ApiResponse({ status: 200, schema: ADMIN_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  getSession(@Res({ passthrough: true }) response: Response): AdminSessionResponse {
    return toAdminSessionResponse(response.locals[ADMIN_ACCOUNT_LOCAL] as AuthenticatedAdmin);
  }

  @Get('me')
  @AdminSessionRoute()
  @ApiOperation({
    summary: 'The signed-in person and the applications they administer',
    description:
      'Always a list of applications, with the role in each: the single default application on a self-hosted instance.',
  })
  @ApiResponse({ status: 200, schema: ADMIN_ME_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async getMe(@Res({ passthrough: true }) response: Response): Promise<AdminMeResponse> {
    const admin = response.locals[ADMIN_ACCOUNT_LOCAL] as AuthenticatedAdmin;
    return toAdminMeResponse(admin, await this.ownApplications.execute(admin.id));
  }

  @Delete('session')
  @HttpCode(204)
  @AdminSessionRoute()
  @ApiOperation({ summary: 'Sign out of the console' })
  @ApiResponse({ status: 204, description: 'Signed out: the session no longer works.' })
  @ApiErrorResponses(401, 403)
  async deleteSession(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(ADMIN_AUDIT_EVENTS.signedOut);
    const token = adminSessionTokenOf(request);
    if (token) {
      await this.signOut.execute(token);
    }
    clearAdminSessionCookie(response);
  }

  @Put('session/password')
  @HttpCode(204)
  @AdminSessionRoute()
  @InstanceLevel()
  @ApiOperation({
    summary: 'Change your own password',
    description: 'With the current one. Your other sessions end; this one stays open.',
  })
  @ApiBody({ schema: CHANGE_OWN_PASSWORD_OPENAPI })
  @ApiResponse({ status: 204, description: 'Password changed.' })
  @ApiErrorResponses(400, 401, 403, 429)
  async putPassword(
    @Body(new ZodValidationPipe(changeOwnPasswordSchema)) body: ChangeOwnPasswordBody,
    @Res({ passthrough: true }) response: Response,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(ADMIN_AUDIT_EVENTS.passwordChanged);
    const admin = response.locals[ADMIN_ACCOUNT_LOCAL] as AuthenticatedAdmin;
    try {
      await this.changePassword.execute({
        adminId: admin.id,
        sessionId: admin.sessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  // The session cookie for the browser, the admin for the audit, the CSRF token for the script.
  private opened(opened: OpenedAdminSession, response: Response): AdminSessionResponse {
    setAdminSessionCookie(response, opened.token, opened.session.expiresAt);
    const admin = toAuthenticatedAdmin(opened);
    response.locals[ADMIN_ACCOUNT_LOCAL] = admin;
    return toAdminSessionResponse(admin);
  }
}

// The TCP peer: the console's browser, or the proxy in front of the instance.
function clientIpOf(request: Request): string {
  return request.socket.remoteAddress ?? 'unknown';
}
