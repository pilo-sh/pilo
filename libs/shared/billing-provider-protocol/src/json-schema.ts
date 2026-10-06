import { z } from 'zod';
import {
  JSON_SCHEMA_ID,
  OPERATIONS,
  PROTOCOL_NAME,
  PROTOCOL_VERSION,
} from './billing-provider-protocol.constants.js';
import {
  describeResponseSchema,
  operationSchemas,
  protocolErrorSchema,
} from './billing-provider-protocol.schemas.js';

// The protocol as a JSON Schema document, for adapters written without TypeScript. Committed
// (schemas/) and kept identical to the Zod schemas by a test.
export function protocolJsonSchema(): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: JSON_SCHEMA_ID,
    title: `${PROTOCOL_NAME} protocol ${PROTOCOL_VERSION}`,
    protocolVersion: PROTOCOL_VERSION,
    describe: toJson(describeResponseSchema),
    error: toJson(protocolErrorSchema),
    operations: Object.fromEntries(
      OPERATIONS.map((operation) => [
        operation,
        {
          request: toJson(operationSchemas[operation].request),
          result: toJson(operationSchemas[operation].result),
        },
      ]),
    ),
  };
}

function toJson(schema: z.ZodType): unknown {
  return z.toJSONSchema(schema, { target: 'draft-2020-12' });
}
