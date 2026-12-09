// Regenerates both SDKs from the committed OpenAPI contract: `pnpm sdks:generate`.
// Deterministic: the same contract and names give the same files, and CI fails on any difference.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goFiles } from './lib/go.mjs';
import { planOf, shareErrorEnvelope } from './lib/plan.mjs';
import { runtimeContract } from './lib/runtime-contract.mjs';
import { contractTypesFile, modelsFile, resourcesFile } from './lib/typescript.mjs';
import { webhookVectors } from './lib/webhook-vectors.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CONTRACT = 'apps/api/openapi.json';
const NAMES = 'sdks/operations.json';
const TYPESCRIPT_GENERATED = 'sdks/typescript/src/generated';
const GO_MODULE = 'sdks/go';
const WEBHOOK_VECTORS = ['sdks/typescript/testdata', 'sdks/go/testdata'];

function read(path) {
  return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
}

function write(path, content) {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  writeFileSync(join(ROOT, path), content);
}

const document = shareErrorEnvelope(runtimeContract(read(CONTRACT)));
const plan = planOf(document, read(NAMES));

write(`${TYPESCRIPT_GENERATED}/runtime-api.types.ts`, await contractTypesFile(document));
write(`${TYPESCRIPT_GENERATED}/models.types.ts`, modelsFile(plan));
write(`${TYPESCRIPT_GENERATED}/resources.ts`, resourcesFile(plan));

for (const [file, content] of Object.entries(goFiles(plan))) write(`${GO_MODULE}/${file}`, content);

const vectors = `${JSON.stringify(await webhookVectors(), null, 2)}\n`;
for (const directory of WEBHOOK_VECTORS) write(`${directory}/webhook-vectors.json`, vectors);

console.log(
  `SDKs generated: ${plan.operations.length} operations in ${plan.groups.length} resources, ${plan.models.length} shared models.`,
);
