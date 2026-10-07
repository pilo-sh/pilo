import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './architecture.constants.js';

// Every action a workflow uses is pinned to a full commit SHA (#69): a moved tag can never change
// the code that builds, pushes and signs a release (those jobs hold contents, packages and
// id-token write permissions).
const workflows = join(ROOT, '.github', 'workflows');

describe('GitHub workflows', () => {
  it('pin every action to a full commit SHA', () => {
    const unpinned = readdirSync(workflows)
      .filter((file) => file.endsWith('.yml'))
      .flatMap((file) =>
        readFileSync(join(workflows, file), 'utf8')
          .split('\n')
          .filter((line) => /^\s*(-\s+)?uses:/.test(line))
          .filter(
            (line) => !/uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40}(\s+#\s+v[\d.]+)?\s*$/.test(line),
          )
          .map((line) => `${file}: ${line.trim()}`),
      );
    expect(unpinned).toEqual([]);
  });
});
