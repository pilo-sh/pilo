import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JSON_SCHEMA_FILE, OPERATIONS } from './billing-provider-protocol.constants.js';
import { operationSchemas } from './billing-provider-protocol.schemas.js';
import { protocolJsonSchema } from './json-schema.js';

describe('billing-provider-protocol/v1', () => {
  it('commits the JSON Schema of the wire contract, identical to the schemas', () => {
    const committed = JSON.parse(
      readFileSync(new URL(`../${JSON_SCHEMA_FILE}`, import.meta.url), 'utf8'),
    );
    // Regenerate with: pnpm nx schema billing-provider-protocol
    expect(committed).toEqual(protocolJsonSchema());
  });

  it('describes every operation and refuses unknown fields', () => {
    expect(Object.keys(operationSchemas).toSorted()).toEqual([...OPERATIONS].toSorted());
    const credentials = { apiSecret: 'sk', webhookSecret: 'wh' };
    expect(
      operationSchemas.retrievePrice.request.safeParse({ credentials, externalPriceId: 'p' })
        .success,
    ).toBe(true);
    expect(
      operationSchemas.retrievePrice.request.safeParse({
        credentials,
        externalPriceId: 'p',
        stripeExpand: ['x'],
      }).success,
    ).toBe(false);
  });
});
