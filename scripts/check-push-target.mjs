// pre-push hook: reject pushes that target main. Git writes one line per ref on stdin:
// "<local ref> <local sha> <remote ref> <remote sha>".
import { readFileSync } from 'node:fs';

const PROTECTED_REFS = new Set(['refs/heads/main']);

const targets = readFileSync(0, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split(' ')[2]);

if (targets.some((ref) => PROTECTED_REFS.has(ref))) {
  console.error('✗ Direct pushes to main are not allowed.');
  console.error('  Push a branch named <type>/<issue>-<slug> and open a pull request.');
  console.error('  See docs/CONTRIBUTING.md.');
  process.exit(1);
}
