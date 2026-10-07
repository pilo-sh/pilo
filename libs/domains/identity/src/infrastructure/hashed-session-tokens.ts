import { createHash } from 'node:crypto';
import {
  SESSION_MODEL,
  SESSION_TOKEN_ADAPTER_METHODS,
  SESSION_TOKEN_FIELD,
  SESSION_TOKEN_HASH_PREFIX,
} from './identity.constants.js';
import type { AdapterCall, AdapterFactory, AdapterWhere } from './identity.types.js';

// The stored form of a session token. Always hashed, never idempotent: a stored value read from the
// database and presented as a token is hashed again and matches nothing, which is the point.
// Consequence: sessions are never looked up by a stored value (Better Auth's "revoke other
// sessions" by token is not used by Platform; revocation by account, e.g. on password reset, is).
export function storedSessionToken(token: string): string {
  return `${SESSION_TOKEN_HASH_PREFIX}${createHash('sha256').update(token).digest('hex')}`;
}

// Maps the session tokens of a call to their stored form, and remembers the plain ones it saw so
// that results can carry them back to Better Auth (it hands a created session's token to its caller).
function storeTokens(call: AdapterCall, plain: Map<string, string>): AdapterCall {
  const store = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const stored = storedSessionToken(value);
      plain.set(stored, value);
      return stored;
    }
    return Array.isArray(value) ? value.map(store) : value;
  };
  const withToken = (record: Record<string, unknown> | undefined) =>
    record && SESSION_TOKEN_FIELD in record
      ? { ...record, [SESSION_TOKEN_FIELD]: store(record[SESSION_TOKEN_FIELD]) }
      : record;
  return {
    ...call,
    ...(call.where
      ? {
          where: call.where.map((clause: AdapterWhere) =>
            clause.field === SESSION_TOKEN_FIELD
              ? { ...clause, value: store(clause.value) }
              : clause,
          ),
        }
      : {}),
    ...(call.data ? { data: withToken(call.data) } : {}),
    ...(call.update ? { update: withToken(call.update) } : {}),
  };
}

function restoreTokens(result: unknown, plain: Map<string, string>): unknown {
  if (Array.isArray(result)) {
    return result.map((item) => restoreTokens(item, plain));
  }
  if (result && typeof result === 'object' && SESSION_TOKEN_FIELD in result) {
    const token = (result as Record<string, unknown>)[SESSION_TOKEN_FIELD];
    const original = typeof token === 'string' ? plain.get(token) : undefined;
    return original === undefined ? result : { ...result, [SESSION_TOKEN_FIELD]: original };
  }
  return result;
}

function wrapAdapter<T extends object>(adapter: T): T {
  return new Proxy(adapter, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') {
        return value;
      }
      if (property === 'transaction') {
        return (work: (transaction: object) => Promise<unknown>) =>
          value.call(target, (transaction: object) => work(wrapAdapter(transaction)));
      }
      if (typeof property !== 'string' || !SESSION_TOKEN_ADAPTER_METHODS.has(property)) {
        return value.bind(target);
      }
      return async (call: AdapterCall, ...rest: unknown[]) => {
        if (call?.model !== SESSION_MODEL) {
          return value.call(target, call, ...rest);
        }
        const plain = new Map<string, string>();
        const result: unknown = await value.call(target, storeTokens(call, plain), ...rest);
        return restoreTokens(result, plain);
      };
    },
  });
}

// Better Auth's database adapter with session tokens hashed at rest (ADR-013 § 9). Every session
// read, write, update and deletion goes through the adapter: the token is hashed on the way in,
// so the bearer token returned once to the caller is never stored, and nothing else changes for
// Better Auth or the X-Session-Token contract.
export function withHashedSessionTokens<F extends AdapterFactory>(factory: F): F {
  return ((...args: Parameters<F>) => wrapAdapter(factory(...args))) as F;
}
