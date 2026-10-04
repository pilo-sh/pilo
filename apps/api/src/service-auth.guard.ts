import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { ApiConfig } from '@pilo-platform/config';
import { HttpError } from '@pilo-platform/http';
import { API_CONFIG, API_ERROR_CODES, PUBLIC_ROUTE_METADATA } from './api.constants.js';

// Only for infrastructure routes (health checks): business routes are always authenticated.
export function PublicRoute(): ReturnType<typeof SetMetadata> {
  return SetMetadata(PUBLIC_ROUTE_METADATA, true);
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Service-to-service authentication (docs/SECURITY.md): network location is not trusted, the
// BFF presents its bearer token on every request.
@Injectable()
export class ServiceAuthGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.expected = digest(config.bffServiceToken);
  }

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    const header = context.switchToHttp().getRequest<Request>().header('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    // Comparing fixed-length digests keeps the comparison constant-time whatever the input.
    if (scheme === 'Bearer' && token && timingSafeEqual(digest(token), this.expected)) {
      return true;
    }
    throw new HttpError(
      401,
      API_ERROR_CODES.unauthenticated,
      'Missing or invalid service credentials',
    );
  }
}
