import { isIP } from 'node:net';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiHeader } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { CLIENT_IP_HEADER } from '@pilo/http';
import { USER_AGENT_MAX_LENGTH } from '../../domain/identity.constants.js';
import { SESSION_CLIENT } from '../../infrastructure/identity.constants.js';
import { CLIENT_USER_AGENT_HEADER } from './identity.constants.js';

// Runs the routes that open a session with the visitor the application forwards (X-Client-IP,
// X-Client-User-Agent), so that a session born there records them (ADR-028 § 4). Both are
// optional here: the routes that need the address still require it themselves.
@Injectable()
export class SessionClientInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.header(CLIENT_IP_HEADER)?.trim();
    const userAgent = request.header(CLIENT_USER_AGENT_HEADER)?.trim();
    const client = {
      ipAddress: ip && isIP(ip) !== 0 ? ip : null,
      userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX_LENGTH) : null,
    };
    // The handler runs when the stream is subscribed to: inside the visitor's context.
    return new Observable((subscriber) =>
      SESSION_CLIENT.run(client, () => next.handle().subscribe(subscriber)),
    );
  }
}

// The header in the contract of the routes that open a session.
export function ApiClientUserAgentHeader(): MethodDecorator & ClassDecorator {
  return ApiHeader({
    name: CLIENT_USER_AGENT_HEADER,
    required: false,
    description:
      'User agent of the visitor the caller acts for. Stored with a session it opens, and shown to its owner as browser and system (`GET /v1/me/sessions`).',
    example: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15',
  });
}
