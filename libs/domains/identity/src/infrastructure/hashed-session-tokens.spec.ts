import { describe, expect, it } from 'vitest';
import { storedSessionToken, withHashedSessionTokens } from './hashed-session-tokens.js';

interface Row {
  id: string;
  token?: string;
  userId?: string;
  email?: string;
}
interface Call {
  model: string;
  where?: { field: string; value: unknown; operator?: string }[];
  data?: Row;
  update?: Partial<Row>;
}

// A tiny in-memory adapter standing for Better Auth's drizzle adapter.
function memoryAdapter() {
  const rows: Record<string, Row[]> = { session: [], user: [] };
  const matches = (row: Row, where: Call['where'] = []) =>
    where.every((clause) => {
      const value = row[clause.field as keyof Row];
      return Array.isArray(clause.value) ? clause.value.includes(value) : value === clause.value;
    });
  const adapter = {
    rows,
    async create({ model, data }: Call) {
      rows[model]?.push({ ...(data as Row) });
      return { ...(data as Row) };
    },
    async findOne({ model, where }: Call) {
      return rows[model]?.find((row) => matches(row, where)) ?? null;
    },
    async findMany({ model, where }: Call) {
      return rows[model]?.filter((row) => matches(row, where)) ?? [];
    },
    async update({ model, where, update }: Call) {
      const row = rows[model]?.find((candidate) => matches(candidate, where));
      return row ? Object.assign(row, update) : null;
    },
    async deleteMany({ model, where }: Call) {
      const before = rows[model]?.length ?? 0;
      rows[model] = (rows[model] ?? []).filter((row) => !matches(row, where));
      return before - (rows[model]?.length ?? 0);
    },
  };
  return Object.assign(adapter, {
    transaction: async <T>(work: (transaction: typeof adapter) => Promise<T>) => work(adapter),
  });
}

const setup = () => {
  const inner = memoryAdapter();
  const adapter = withHashedSessionTokens(() => inner)();
  return { inner, adapter };
};

describe('session tokens hashed at rest (ADR-013 § 9)', () => {
  it('stores only the hash and hands the token back once, at creation', async () => {
    const { inner, adapter } = setup();
    const created = await adapter.create({
      model: 'session',
      data: { id: 'ses_1', token: 'plain-token', userId: 'usr_1' },
    });
    expect(created.token).toBe('plain-token');
    expect(inner.rows['session']?.[0]?.token).toBe(storedSessionToken('plain-token'));
    expect(JSON.stringify(inner.rows)).not.toContain('plain-token');
  });

  it('finds, updates and deletes a session by its token', async () => {
    const { adapter } = setup();
    await adapter.create({
      model: 'session',
      data: { id: 'ses_1', token: 'tok', userId: 'usr_1' },
    });
    const byToken = [{ field: 'token', value: 'tok' }];
    expect(await adapter.findOne({ model: 'session', where: byToken })).toMatchObject({
      id: 'ses_1',
      token: 'tok',
    });
    expect(
      await adapter.update({ model: 'session', where: byToken, update: { userId: 'usr_2' } }),
    ).toMatchObject({ token: 'tok', userId: 'usr_2' });
    expect(await adapter.deleteMany({ model: 'session', where: byToken })).toBe(1);
    expect(await adapter.findOne({ model: 'session', where: byToken })).toBeNull();
  });

  it('never accepts the stored value read from the database as a token', async () => {
    const { inner, adapter } = setup();
    await adapter.create({
      model: 'session',
      data: { id: 'ses_1', token: 'tok', userId: 'usr_1' },
    });
    const leaked = inner.rows['session']?.[0]?.token ?? '';
    expect(leaked).toBe(storedSessionToken('tok'));
    expect(
      await adapter.findOne({ model: 'session', where: [{ field: 'token', value: leaked }] }),
    ).toBeNull();
    expect(
      await adapter.deleteMany({ model: 'session', where: [{ field: 'token', value: [leaked] }] }),
    ).toBe(0);
  });

  it("revokes an account's sessions without their tokens (password reset)", async () => {
    const { adapter } = setup();
    for (const token of ['a', 'b']) {
      // oxlint-disable-next-line no-await-in-loop
      await adapter.create({ model: 'session', data: { id: token, token, userId: 'usr_1' } });
    }
    expect(
      await adapter.deleteMany({ model: 'session', where: [{ field: 'userId', value: 'usr_1' }] }),
    ).toBe(2);
  });

  it('hashes inside transactions too, and leaves other models alone', async () => {
    const { inner, adapter } = setup();
    await adapter.transaction(async (transaction) => {
      await transaction.create({ model: 'session', data: { id: 'ses_1', token: 'tok' } });
      await transaction.create({ model: 'user', data: { id: 'usr_1', token: 'not-a-session' } });
    });
    expect(inner.rows['session']?.[0]?.token).toBe(storedSessionToken('tok'));
    expect(inner.rows['user']?.[0]?.token).toBe('not-a-session');
  });
});
