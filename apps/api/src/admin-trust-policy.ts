import { readFileSync } from 'node:fs';
import { ADMIN_TRUST_POLICY_FILE } from './api.constants.js';
import { adminTrustPolicySchema } from './api.schemas.js';
import type { AdminTrustPolicy } from './api.types.js';

// Reads the trust policy shipped with the release (ADR-013 § 3). Its location is fixed: neither
// the environment nor a token can point Platform at another issuer.
export function loadAdminTrustPolicy(file = ADMIN_TRUST_POLICY_FILE): AdminTrustPolicy {
  return adminTrustPolicySchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}
