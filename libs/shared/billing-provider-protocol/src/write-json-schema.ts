import { writeFileSync } from 'node:fs';
import { JSON_SCHEMA_FILE } from './billing-provider-protocol.constants.js';
import { protocolJsonSchema } from './json-schema.js';

// pnpm nx schema billing-provider-protocol: regenerates the committed JSON Schema.
writeFileSync(
  new URL(`../${JSON_SCHEMA_FILE}`, import.meta.url),
  `${JSON.stringify(protocolJsonSchema(), null, 2)}\n`,
);
