import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AuthenticateApiKey } from '@pilo-platform/api-keys';
import type { ApiConfig } from '@pilo-platform/config';
import { HttpError, ROUTE_AUDIENCE_METADATA, type RouteAudience } from '@pilo-platform/http';
import { API_CONFIG, API_ERROR_CODES, BEARER_SCHEME } from './api.constants.js';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function bearerToken(request: Request): string | undefined {
  const [scheme, token] = (request.header('authorization') ?? '').split(' ');
  return scheme === BEARER_SCHEME && token ? token : undefined;
}

// Authenticates every request according to the route audience (ADR-007, docs/SECURITY.md):
// admin routes need the instance admin secret, runtime routes an active API key. Routes
// without audience metadata are runtime routes.
@Injectable()
export class InstanceAuthGuard implements CanActivate {
  private readonly adminSecretDigest: Buffer;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthenticateApiKey) private readonly authenticateApiKey: AuthenticateApiKey,
    @Inject(API_CONFIG) config: ApiConfig,
  ) {
    this.adminSecretDigest = digest(config.adminSecret);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const audience =
      this.reflector.getAllAndOverride<RouteAudience | undefined>(ROUTE_AUDIENCE_METADATA, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'runtime';
    if (audience === 'public') {
      return true;
    }

    const http = context.switchToHttp();
    const token = bearerToken(http.getRequest<Request>());
    if (token && audience === 'admin' && this.isAdminSecret(token)) {
      return true;
    }
    if (token && audience === 'runtime') {
      const apiKey = await this.authenticateApiKey.execute(token);
      if (apiKey) {
        // Correlation only: logs may name the key, never its secret.
        http.getResponse<Response>().locals['apiKeyId'] = apiKey.id;
        return true;
      }
    }
    throw new HttpError(401, API_ERROR_CODES.unauthenticated, 'Missing or invalid credentials');
  }

  // Comparing fixed-length digests keeps the comparison constant-time whatever the input.
  private isAdminSecret(token: string): boolean {
    return timingSafeEqual(digest(token), this.adminSecretDigest);
  }
}
