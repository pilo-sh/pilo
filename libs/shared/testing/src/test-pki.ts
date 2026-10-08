import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_PKI_SCRIPT } from './testing.constants.js';
import type { TestPki } from './testing.types.js';

function run(...args: string[]): void {
  execFileSync('bash', [fileURLToPath(TEST_PKI_SCRIPT), ...args], { stdio: 'pipe' });
}

// Throwaway CAs and workload certificates for TLS tests, generated in a temporary directory by the
// same script as the image acceptances. Nothing is committed and nothing reaches an image.
export function createTestPki(): TestPki {
  const directory = mkdtempSync(join(tmpdir(), 'test-pki-'));
  return {
    directory,
    ca: (name) => {
      run('ca', directory, name);
      return join(directory, `${name}.ca.pem`);
    },
    leaf: (ca, name, identity) => {
      run('leaf', directory, ca, name, identity ?? '-');
      return {
        certFile: join(directory, `${name}.pem`),
        keyFile: join(directory, `${name}.key`),
        trustFile: join(directory, `${ca}.ca.pem`),
      };
    },
    remove: () => rmSync(directory, { recursive: true, force: true }),
  };
}
