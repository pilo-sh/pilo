import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './architecture.constants.js';

// Anyone can install and build Pilo from the public registry (#551): the console's design
// system lives in this repository (@pilo/ui), and the private npm scope it came from is never
// referenced again, in a file or in the lockfile. The name is assembled so this file does not
// match itself.
const privateScope = ['@', 'shadcn', 'stack'].join('');

describe('public dependencies', () => {
  it('never references the former private design system scope', () => {
    const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
    expect(files).toContain('pnpm-lock.yaml');
    expect(
      files.filter((file) => {
        try {
          return readFileSync(join(ROOT, file), 'utf8').includes(privateScope);
        } catch {
          return false;
        }
      }),
    ).toEqual([]);
  });
});
