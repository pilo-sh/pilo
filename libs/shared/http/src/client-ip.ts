import { isIP } from 'node:net';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { CLIENT_IP_EXAMPLE, CLIENT_IP_HEADER, HTTP_ERROR_CODES } from './http.constants.js';
import { HttpError } from './http-error.js';

function extractClientIp(_data: unknown, context: ExecutionContext): string {
  const request = context.switchToHttp().getRequest<Request>();
  const value = request.header(CLIENT_IP_HEADER)?.trim();
  if (!value || isIP(value) === 0) {
    throw new HttpError(
      400,
      HTTP_ERROR_CODES.clientIpRequired,
      `A valid visitor IP address is required in the ${CLIENT_IP_HEADER} header`,
    );
  }
  return value;
}

// Parameter decorator: the visitor IP forwarded by the customer's backend (see CLIENT_IP_HEADER).
export const ClientIp = createParamDecorator(extractClientIp);

export function ApiClientIpHeader(): MethodDecorator & ClassDecorator {
  return ApiHeader({
    name: CLIENT_IP_HEADER,
    required: true,
    description: 'IP address of the visitor the caller acts for (used for rate limiting).',
    example: CLIENT_IP_EXAMPLE,
  });
}
