import { describe, expect, it } from 'vitest';
import {
  InsufficientCreditsError,
  ReservationClosedError,
  ReservationConflictError,
  ReservationNotFoundError,
  UnknownReservationError,
  UsageInvalidError,
} from '../domain/errors.js';
import { CreditsEngine } from './credits-engine.js';
import { DefineMeter } from './define-meter.js';
import { GetOrganizationCredits } from './get-organization-credits.js';
import { GetReservation } from './get-reservation.js';
import { LinkSourceCredential } from './link-source-credential.js';
import { OrganizationAccess } from './organization-access.js';
import { PublishPricingVersion } from './publish-pricing-version.js';
import { RecordUsageEvent } from './record-usage-event.js';
import { RegisterSource } from './register-source.js';
import { ReleaseReservation } from './release-reservation.js';
import { ReserveCredits } from './reserve-credits.js';
import { SettleReservation } from './settle-reservation.js';
import {
  InMemoryAllocations,
  InMemoryApiKeys,
  InMemoryCredits,
  InMemoryMeters,
  InMemoryOrganizations,
  InMemoryPricingVersions,
  InMemorySources,
  InMemoryUsageSettings,
  JsonHasher,
} from './testing.js';
import { UpdateUsageSettings } from './update-usage-settings.js';

const HOUR = 3_600_000;
const reserve = (amount: number, idempotencyKey = 'op_1') => ({
  apiKeyId: 'key_core',
  organizationId: 'org_1',
  amount,
  idempotencyKey,
});
// 1 credit per token.
const tokens = (quantity: number, id: string, reservationId?: string) => ({
  apiKeyId: 'key_core',
  id,
  organizationId: 'org_1',
  reservationId,
  occurredAt: new Date('2026-10-05T10:00:00Z'),
  items: [{ meter: 'llm.tokens', quantity, dimensions: {} }],
});

async function setup() {
  let now = new Date('2026-10-05T10:00:00Z');
  const clock = () => now;
  const meters = new InMemoryMeters();
  const sources = new InMemorySources();
  const pricing = new InMemoryPricingVersions();
  const settings = new InMemoryUsageSettings();
  const store = new InMemoryCredits();
  const allocations = new InMemoryAllocations();
  const organizations = new InMemoryOrganizations();
  organizations.organizations.add('org_1').add('org_2');
  const apiKeys = new InMemoryApiKeys();
  apiKeys.active.add('key_core').add('key_worker');
  await new DefineMeter(meters, clock).execute({ key: 'llm.tokens', unit: 'token' });
  const link = new LinkSourceCredential(sources, apiKeys, clock);
  for (const [key, apiKeyId] of [
    ['core', 'key_core'],
    ['worker', 'key_worker'],
  ] as const) {
    await new RegisterSource(sources, clock).execute({ key, displayName: key });
    await link.execute({ sourceKey: key, apiKeyId });
  }
  await new PublishPricingVersion(pricing, meters, clock).execute({
    rules: [{ meter: 'llm.tokens', dimensions: {}, rate: 1, priority: 0 }],
  });
  // 100 credits until the end of the month.
  allocations.credits = [
    {
      id: 'alc_month',
      amount: 100,
      periodStart: new Date('2026-10-01T00:00:00Z'),
      periodEnd: new Date('2026-11-01T00:00:00Z'),
      expiresAt: new Date('2026-11-01T00:00:00Z'),
    },
  ];
  const access = new OrganizationAccess(organizations, organizations);
  const engine = new CreditsEngine(allocations, settings);
  return {
    store,
    travel: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    reserve: new ReserveCredits({
      access,
      sources,
      store,
      engine,
      hasher: new JsonHasher(),
      clock,
    }),
    settle: new SettleReservation(sources, store, clock),
    release: new ReleaseReservation(sources, store, clock),
    get: new GetReservation(sources, store, clock),
    record: new RecordUsageEvent({
      access,
      sources,
      meters,
      pricing,
      store,
      engine,
      hasher: new JsonHasher(),
      clock,
    }),
    credits: new GetOrganizationCredits(access, store, engine, clock),
    settings: new UpdateUsageSettings(settings, clock),
  };
}

const ids = (reservationId: string) => ({
  apiKeyId: 'key_core',
  organizationId: 'org_1',
  reservationId,
});

describe('credit reservations', () => {
  it('holds capacity atomically without touching grants or the ledger', async () => {
    const context = await setup();
    const { reservation } = await context.reserve.execute(reserve(60));
    expect(reservation.toState()).toMatchObject({ status: 'PENDING', amountMicro: 60_000_000 });
    // 100 available, 60 held: 40 left to reserve, credits unchanged.
    await expect(context.reserve.execute(reserve(41, 'op_2'))).rejects.toThrow(
      InsufficientCreditsError,
    );
    await context.reserve.execute(reserve(40, 'op_2'));
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({ availableMicro: 100_000_000, reservedMicro: 100_000_000 });
    expect(context.store.ledger.map((entry) => entry.kind)).toEqual(['grant']);
  });

  it('is idempotent per source and idempotency key', async () => {
    const context = await setup();
    const first = await context.reserve.execute(reserve(10));
    const again = await context.reserve.execute(reserve(10));
    expect(again).toMatchObject({ created: false });
    expect(again.reservation.id).toBe(first.reservation.id);
    await expect(context.reserve.execute(reserve(11))).rejects.toThrow(ReservationConflictError);
  });

  it('settles on the real usage: the rest is freed, overspending becomes debt', async () => {
    const context = await setup();
    const small = (await context.reserve.execute(reserve(50))).reservation;
    await context.record.execute(tokens(30, 'e1', small.id));
    let settled = await context.settle.execute(ids(small.id));
    expect(settled.toState()).toMatchObject({ status: 'SETTLED', consumedMicro: 30_000_000 });
    expect(settled.heldMicro(new Date())).toBe(0);
    // Retrying the settlement changes nothing.
    settled = await context.settle.execute(ids(small.id));
    expect(settled.toState().consumedMicro).toBe(30_000_000);
    await expect(context.release.execute(ids(small.id))).rejects.toThrow(ReservationClosedError);

    // 70 left: reserve 70, consume 90.
    const big = (await context.reserve.execute(reserve(70, 'op_2'))).reservation;
    await context.record.execute(tokens(90, 'e2', big.id));
    await context.settle.execute(ids(big.id));
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({
      availableMicro: -20_000_000,
      debtMicro: 20_000_000,
      reservedMicro: 0,
    });
    // Only events move the ledger.
    expect(context.store.ledger.map((entry) => [entry.kind, entry.amountMicro])).toEqual([
      ['grant', 100_000_000],
      ['consumption', -30_000_000],
      ['consumption', -90_000_000],
    ]);
  });

  it('releases idempotently and frees the capacity', async () => {
    const context = await setup();
    const { reservation } = await context.reserve.execute(reserve(100));
    await context.release.execute(ids(reservation.id));
    await expect(context.release.execute(ids(reservation.id))).resolves.toMatchObject({
      id: reservation.id,
    });
    await expect(context.settle.execute(ids(reservation.id))).rejects.toThrow(
      ReservationClosedError,
    );
    await expect(context.reserve.execute(reserve(100, 'op_2'))).resolves.toMatchObject({
      created: true,
    });
  });

  it('expires lazily at the next interaction, without any ledger entry', async () => {
    const context = await setup();
    const { reservation } = await context.reserve.execute(reserve(80));
    context.travel(2 * HOUR);
    // No job: reading the credits is enough to stop holding the 80.
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({ availableMicro: 100_000_000, reservedMicro: 0 });
    expect(context.store.reservations.get(reservation.id)).toMatchObject({
      status: 'EXPIRED',
      closedAt: new Date('2026-10-05T11:00:00Z'),
    });
    expect(context.store.ledger.map((entry) => entry.kind)).toEqual(['grant']);
    await expect(context.settle.execute(ids(reservation.id))).rejects.toThrow(
      ReservationClosedError,
    );
    await expect(context.reserve.execute(reserve(100, 'op_2'))).resolves.toMatchObject({
      created: true,
    });
  });

  it('holds only what its events have not consumed yet', async () => {
    const context = await setup();
    // 100 credits: A reserves 80 and consumes 30 without settling.
    const a = (await context.reserve.execute(reserve(80, 'a'))).reservation;
    await context.record.execute(tokens(30, 'a1', a.id));
    // 70 left, A still holds 50: 20 are reservable, not 21.
    await expect(context.reserve.execute(reserve(21, 'c'))).rejects.toThrow(
      InsufficientCreditsError,
    );
    await context.reserve.execute(reserve(20, 'b'));
    await expect(context.reserve.execute(reserve(1, 'c'))).rejects.toThrow(
      InsufficientCreditsError,
    );
  });

  it('holds nothing once its events consumed more than reserved', async () => {
    const context = await setup();
    const a = (await context.reserve.execute(reserve(80, 'a'))).reservation;
    await context.record.execute(tokens(90, 'a1', a.id));
    // 10 left, A holds 0: 10 are reservable.
    await context.reserve.execute(reserve(10, 'b'));
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({ availableMicro: 10_000_000, reservedMicro: 10_000_000 });
  });

  it('accepts no new event once settled, released or expired', async () => {
    const context = await setup();
    const settled = (await context.reserve.execute(reserve(50, 's'))).reservation;
    await context.record.execute(tokens(20, 's1', settled.id));
    await context.settle.execute(ids(settled.id));
    await expect(context.record.execute(tokens(5, 's2', settled.id))).rejects.toThrow(
      ReservationClosedError,
    );
    // A retry of an event already recorded stays idempotent.
    await expect(context.record.execute(tokens(20, 's1', settled.id))).resolves.toMatchObject({
      created: false,
    });
    const released = (await context.reserve.execute(reserve(10, 'r'))).reservation;
    await context.release.execute(ids(released.id));
    await expect(context.record.execute(tokens(1, 'r1', released.id))).rejects.toThrow(
      ReservationClosedError,
    );
    const expiring = (await context.reserve.execute(reserve(10, 'e'))).reservation;
    context.travel(2 * HOUR);
    await expect(context.record.execute(tokens(1, 'e1', expiring.id))).rejects.toThrow(
      ReservationClosedError,
    );
    // The consumption is reported without the reservation.
    await expect(context.record.execute(tokens(5, 's2'))).resolves.toMatchObject({
      created: true,
    });
    expect(context.store.reservations.get(settled.id)?.consumedMicro).toBe(20_000_000);
  });

  it('keeps a reservation when the credits behind it expire', async () => {
    const context = await setup();
    // October 31st, 23:00: reserved until 06:00, after the monthly credits expire.
    context.travel(26 * 24 * HOUR + 13 * HOUR);
    const { reservation } = await context.reserve.execute({
      ...reserve(50),
      expiresAt: new Date('2026-11-01T06:00:00Z'),
    });
    context.travel(2 * HOUR);
    expect((await context.get.execute(ids(reservation.id))).toState().status).toBe('PENDING');
    await context.record.execute(tokens(30, 'e1', reservation.id));
    await context.settle.execute(ids(reservation.id));
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({ availableMicro: -30_000_000, debtMicro: 30_000_000 });
  });

  it('may reserve into debt under ALLOW_DEBT, within the limit', async () => {
    const context = await setup();
    await context.settings.execute({ reservationPolicy: 'ALLOW_DEBT', debtLimit: 25 });
    await context.reserve.execute(reserve(120));
    await expect(context.reserve.execute(reserve(6, 'op_2'))).rejects.toThrow(
      InsufficientCreditsError,
    );
    await context.reserve.execute(reserve(5, 'op_2'));
  });

  it('belongs to its source and stays within the maximum duration', async () => {
    const context = await setup();
    const { reservation } = await context.reserve.execute(reserve(10));
    const fromWorker = { ...ids(reservation.id), apiKeyId: 'key_worker' };
    await expect(context.settle.execute(fromWorker)).rejects.toThrow(ReservationNotFoundError);
    await expect(
      context.record.execute({ ...tokens(1, 'w1', reservation.id), apiKeyId: 'key_worker' }),
    ).rejects.toThrow(UnknownReservationError);
    // Nor can an event of another organization use it.
    await expect(
      context.record.execute({ ...tokens(1, 'o1', reservation.id), organizationId: 'org_2' }),
    ).rejects.toThrow(UnknownReservationError);
    await expect(
      context.settle.execute({ ...ids(reservation.id), organizationId: 'org_2' }),
    ).rejects.toThrow(ReservationNotFoundError);
    // The same idempotency key under another source is another reservation.
    await expect(
      context.reserve.execute({ ...reserve(10), apiKeyId: 'key_worker' }),
    ).resolves.toMatchObject({ created: true });
    await expect(
      context.reserve.execute({
        ...reserve(10, 'op_far'),
        expiresAt: new Date('2026-10-07T10:00:00Z'),
      }),
    ).rejects.toThrow(UsageInvalidError);
  });
});
