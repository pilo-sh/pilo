// Writes the documentation's API reference (apps/docs/api-reference/openapi.json) from the API's
// contract (apps/api/openapi.json): the same document, without the operator API, which serves
// whoever runs several applications from one instance and is not part of an application's API.
// Run after `pnpm nx openapi api`; `--check` exits 1 when the reference is out of date (CI).
import { readFileSync, writeFileSync } from 'node:fs';

const source = new URL('../apps/api/openapi.json', import.meta.url);
const target = new URL('../apps/docs/api-reference/openapi.json', import.meta.url);

function reference(contract) {
  const paths = Object.fromEntries(
    Object.entries(contract.paths).filter(([path]) => !path.startsWith('/v1/operator')),
  );
  const tags = (contract.tags ?? []).filter((tag) => tag.name !== 'Operator');
  return `${JSON.stringify({ ...contract, tags, paths }, null, 2)}\n`;
}

const expected = reference(JSON.parse(readFileSync(source, 'utf8')));
if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8');
  } catch {}
  if (current !== expected) {
    console.error('apps/docs/api-reference/openapi.json is out of date: run pnpm docs:openapi');
    process.exit(1);
  }
} else {
  writeFileSync(target, expected);
}
