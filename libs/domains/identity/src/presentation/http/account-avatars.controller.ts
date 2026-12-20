import { Controller, Get, Header, Inject, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponses, PublicRoute } from '@pilo/http';
import { IMAGE_CONTENT_TYPES, IMAGE_RESPONSE_HEADERS } from '@pilo/images';
import type { Response } from 'express';
import { AccountAvatars } from '../../application/account-avatars.js';
import { ACCOUNT_AVATAR_ID_EXAMPLE } from './identity.constants.js';
import { toIdentityHttpError } from './identity.mapper.js';

// Uploaded avatars, public (ADR-027 § 2): an image tag sends no credential, so the route names no
// application and finds the photo by its random id. An address never changes content.
@ApiTags('Account avatars')
@PublicRoute()
@Controller('account-avatars')
export class AccountAvatarsController {
  constructor(@Inject(AccountAvatars) private readonly avatars: AccountAvatars) {}

  @Get(':avatarId')
  @ApiOperation({
    operationId: 'account.getAvatar',
    summary: 'An uploaded account photo, public',
    description:
      'The address an account’s `avatarUrl` gives for an uploaded photo: no credential, cached for good. An unknown id, a replaced or removed photo and a deleted account’s answer the same `404`.',
  })
  @ApiParam({ name: 'avatarId', type: String, example: ACCOUNT_AVATAR_ID_EXAMPLE })
  @ApiResponse({
    status: 200,
    content: Object.fromEntries(
      IMAGE_CONTENT_TYPES.map((type) => [type, { schema: { type: 'string', format: 'binary' } }]),
    ),
  })
  @ApiErrorResponses(404)
  @Header('X-Content-Type-Options', IMAGE_RESPONSE_HEADERS.contentTypeOptions)
  async avatar(@Param('avatarId') avatarId: string, @Res() response: Response): Promise<void> {
    try {
      const avatar = await this.avatars.read(avatarId);
      response
        .status(200)
        .set({
          'Content-Type': avatar.contentType,
          'Content-Security-Policy': IMAGE_RESPONSE_HEADERS.contentSecurityPolicy,
          'Cross-Origin-Resource-Policy': IMAGE_RESPONSE_HEADERS.crossOriginResourcePolicy,
          'Cache-Control': IMAGE_RESPONSE_HEADERS.cacheControl,
          ETag: `"${avatar.digest}"`,
        })
        .end(avatar.bytes);
    } catch (error) {
      throw toIdentityHttpError(error);
    }
  }
}
