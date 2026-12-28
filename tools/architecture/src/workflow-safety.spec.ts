import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './architecture.constants.js';

// The repository is public (#549): anyone can open a pull request from a fork. No workflow runs
// a fork's code with secrets or a write token (pull_request_target), and every workflow starts
// from a read-only token, each job asking for what it writes. The CLA check is the one
// pull_request_target workflow: it needs a write token on fork pull requests, and it checks out
// nothing.
const PULL_REQUEST_TARGET_ALLOWED = ['cla.yml'];
const workflows = join(ROOT, '.github', 'workflows');

function read() {
  return readdirSync(workflows)
    .filter((file) => file.endsWith('.yml'))
    .map((file) => ({ file, content: readFileSync(join(workflows, file), 'utf8') }));
}

describe('GitHub workflows on a public repository', () => {
  it('never run on pull_request_target, except the CLA check', () => {
    expect(
      read()
        .filter(({ content }) => /^\s*pull_request_target\s*:/m.test(content))
        .map(({ file }) => file),
    ).toEqual(PULL_REQUEST_TARGET_ALLOWED);
  });

  it('check out no code in a pull_request_target workflow', () => {
    expect(
      read()
        .filter(({ file }) => PULL_REQUEST_TARGET_ALLOWED.includes(file))
        .filter(({ content }) =>
          /actions\/checkout|\bgit (clone|fetch|checkout)\b|\brun:/.test(content),
        )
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
