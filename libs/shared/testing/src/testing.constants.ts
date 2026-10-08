// Same major version as docker-compose.yml.
export const POSTGRES_IMAGE = 'postgres:17-alpine';

// Test SMTP server with an HTTP API to read received emails.
export const MAILPIT_IMAGE = 'axllent/mailpit:v1.27';
export const MAILPIT_SMTP_PORT = 1025;
export const MAILPIT_HTTP_PORT = 8025;
export const MAILPIT_POLL_INTERVAL_MS = 200;
export const MAILPIT_WAIT_TIMEOUT_MS = 20_000;

// pg-boss job table (schema installed by tools/migrate).
export const JOBS_TABLE = 'pgboss.job';

// Tables holding rows seeded by migrations, with the condition selecting the rows tests add.
// Tests changing seeded rows restore them.
export const SEEDED_TABLES: Record<string, string> = { roles: 'key is null' };

// Test-only PKI (scripts/test-pki.sh): throwaway CAs and workload certificates.
export const TEST_PKI_SCRIPT = new URL('../../../../scripts/test-pki.sh', import.meta.url);
