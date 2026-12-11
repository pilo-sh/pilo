// Regenerates both SDKs, and the MCP server's admin client, from the committed OpenAPI contract: `pnpm sdks:generate`.
// Deterministic: the same contract gives the same files, and CI fails on any difference.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminContract, adminOperationsFile, adminOperationsOf } from './lib/admin-contract.mjs';
import { goFiles } from './lib/go.mjs';
import { planOf } from './lib/plan.mjs';
import { runtimeContract } from './lib/runtime-contract.mjs';
import { contractTypesFile, modelsFile, resourcesFile } from './lib/typescript.mjs';
import { webhookVectors } from './lib/webhook-vectors.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CONTRACT = 'apps/api/openapi.json';
const TYPESCRIPT_GENERATED = 'sdks/typescript/src/generated';
const GO_MODULE = 'sdks/go';
const MCP_GENERATED = 'sdks/mcp/src/generated';
const WEBHOOK_VECTORS = ['sdks/typescript/testdata', 'sdks/go/testdata'];

function read(path) {
  return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
}

function write(path, content) {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  writeFileSync(join(ROOT, path), content);
}

const document = runtimeContract(read(CONTRACT));
const plan = planOf(document);

write(`${TYPESCRIPT_GENERATED}/runtime-api.types.ts`, await contractTypesFile(document));
write(`${TYPESCRIPT_GENERATED}/models.types.ts`, modelsFile(plan));
write(`${TYPESCRIPT_GENERATED}/resources.ts`, resourcesFile(plan));

for (const [file, content] of Object.entries(goFiles(plan))) write(`${GO_MODULE}/${file}`, content);

// The MCP server's admin client (sdks/mcp): the admin audience, kept out of the public SDKs.
const admin = adminContract(read(CONTRACT));
const adminOperations = adminOperationsOf(admin);
write(`${MCP_GENERATED}/admin-api.types.ts`, await contractTypesFile(admin));
write(`${MCP_GENERATED}/admin-operations.constants.ts`, adminOperationsFile(adminOperations));

const vectors = `${JSON.stringify(await webhookVectors(), null, 2)}\n`;
for (const directory of WEBHOOK_VECTORS) write(`${directory}/webhook-vectors.json`, vectors);

console.log(
  `SDKs generated: ${plan.operations.length} operations in ${plan.groups.length} resources, ${plan.models.length} shared models; MCP admin client: ${adminOperations.length} admin operations.`,
);
