import { isIP } from 'node:net';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';
import { HttpError } from './http-error.js';

// The BFF calls Platform server to server: the TCP peer is the BFF, not the visitor. The BFF
// forwards the visitor's address in this header. It is trusted only because every request is
// service-authenticated (apps/api ServiceAuthGuard).
export const CLIENT_IP_HEADER = 'x-client-ip';

export const ClientIp = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<Request>();
  const value = request.header(CLIENT_IP_HEADER)?.trim();
  if (!value || isIP(value) === 0) {
    throw new HttpError(
      400,
      'CLIENT_IP_REQUIRED',
      `A valid visitor IP address is required in the ${CLIENT_IP_HEADER} header`,
    );
  }
  return value;
});

export const ApiClientIpHeader = () =>
  ApiHeader({
    name: CLIENT_IP_HEADER,
    required: true,
    description: 'IP address of the visitor the BFF acts for (used for rate limiting).',
    example: '203.0.113.7',
  });
