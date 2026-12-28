import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './architecture.constants.js';

// The repository is public (#549): anyone can open a pull request from a fork. No workflow runs
// a fork's code with secrets or a write token (pull_request_target), and every workflow starts
// from a read-only token, each job asking for what it writes.
const workflows = join(ROOT, '.github', 'workflows');

function read() {
  return readdirSync(workflows)
    .filter((file) => file.endsWith('.yml'))
    .map((file) => ({ file, content: readFileSync(join(workflows, file), 'utf8') }));
}

describe('GitHub workflows on a public repository', () => {
  it('never run on pull_request_target', () => {
    expect(
      read()
        .filter(({ content }) => /^\s*pull_request_target\s*:/m.test(content))
        .map(({ file }) => file),
    ).toEqual([]);
  });

  it('declare read-only default permissions', () => {
    expect(
      read()
        .filter(({ content }) => !/^permissions:\n {2}contents: read\n/m.test(content))
        .map(({ file }) => file),
    ).toEqual([]);
  });
});
