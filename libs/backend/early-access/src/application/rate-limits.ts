import type { RateLimitRule } from '@pilo-platform/rate-limit';

// Public endpoints (docs/platform-needs.md): limited per visitor IP and per address.
// Initial values, to be tuned with real traffic.
export const EARLY_ACCESS_RATE_LIMITS = {
  requestPerIp: { name: 'early-access.request.ip', limit: 10, windowSeconds: 3600 },
  requestPerEmail: { name: 'early-access.request.email', limit: 5, windowSeconds: 3600 },
  describePerIp: { name: 'early-access.describe.ip', limit: 30, windowSeconds: 3600 },
  describePerEmail: { name: 'early-access.describe.email', limit: 10, windowSeconds: 3600 },
} satisfies Record<string, RateLimitRule>;
