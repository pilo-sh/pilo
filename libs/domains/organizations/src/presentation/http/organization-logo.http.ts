import type { Request } from 'express';

// The uploaded image, as the raw body parser read it for an image content type (ADR-026 § 2).
// Any other body reads as no bytes, which the logo reader refuses as an unsupported format.
export function logoBytesOf(request: Request): Buffer {
  const body: unknown = request.body;
  return Buffer.isBuffer(body) ? body : Buffer.alloc(0);
}
