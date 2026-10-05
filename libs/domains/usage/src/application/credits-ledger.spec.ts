import { describe, expect, it } from 'vitest';
import { CreditGrant } from '../domain/credit-grant.js';
import { CreditReservation } from '../domain/credit-reservation.js';
import { InsufficientCreditsError, ReservationClosedError } from '../domain/errors.js';
import { CreditsEngine } from './credits-engine.js';
import { DefineMeter } from './define-meter.js';
import { GetOrganizationCredits } from './get-organization-credits.js';
import { GrantCredits } from './grant-credits.js';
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

const DAY = 86_400_000;
const SEEDS = 100;
const STEPS = 40;

// Deterministic pseudo-random numbers (mulberry32): a failing seed replays the same run.
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return { next, int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)) };
}

async function world() {
  let now = new Date('2026-10-01T00:00:00Z');
  const clock = () => now;
  const meters = new InMemoryMeters();
  const sources = new InMemorySources();
  const pricing = new InMemoryPricingVersions();
  const store = new InMemoryCredits();
  const allocations = new InMemoryAllocations();
  const organizations = new InMemoryOrganizations();
  organizations.organizations.add('org_1');
  const apiKeys = new InMemoryApiKeys();
  apiKeys.active.add('key_core');
  await new DefineMeter(meters, clock).execute({ key: 'llm.tokens', unit: 'token' });
  await new RegisterSource(sources, clock).execute({ key: 'core', displayName: 'Core' });
  await new LinkSourceCredential(sources, apiKeys, clock).execute({
    sourceKey: 'core',
    apiKeyId: 'key_core',
  });
  await new PublishPricingVersion(pricing, meters, clock).execute({
    rules: [{ meter: 'llm.tokens', dimensions: {}, rate: 0.01, priority: 0 }],
  });
  const access = new OrganizationAccess(organizations, organizations);
  const engine = new CreditsEngine(allocations, new InMemoryUsageSettings());
  return {
    store,
    allocations,
    clock,
    travel: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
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
    grant: new GrantCredits(access, store, engine, clock),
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
    read: new GetOrganizationCredits(access, store, engine, clock),
  };
}

type Operation =
  | { kind: 'reserve'; credits: number; key: string }
  | { kind: 'settle' | 'release'; index: number }
  | { kind: 'allocation'; credits: number; days: number }
  | { kind: 'grant'; credits: number; expiresInDays: number | null }
  | {
      kind: 'usage';
      id: string;
      quantity: number;
      occurredAt: string;
      reservationId: string | null;
    }
  | { kind: 'read' }
  | { kind: 'travel'; days: number };

function pick(
  rng: ReturnType<typeof random>,
  step: number,
  now: Date,
  sent: Extract<Operation, { kind: 'usage' }>[],
  reservationIds: string[],
): Operation {
  const roll = rng.next();
  if (roll < 0.08) {
    return { kind: 'reserve', credits: rng.int(1, 60), key: `op_${step}` };
  }
  if (roll < 0.12) {
    return { kind: rng.next() < 0.5 ? 'settle' : 'release', index: rng.int(0, 9) };
  }
  if (roll < 0.2) {
    return { kind: 'allocation', credits: rng.int(1, 50), days: rng.int(1, 30) };
  }
  if (roll < 0.25) {
    return {
      kind: 'grant',
      credits: rng.int(1, 30),
      expiresInDays: rng.next() < 0.5 ? null : rng.int(1, 20),
    };
  }
  if (roll < 0.35 && sent.length > 0) {
    // A retry of an event already sent, with the same content.
    return sent[rng.int(0, sent.length - 1)]!;
  }
  if (roll < 0.75) {
    return {
      kind: 'usage',
      id: `e${step}`,
      quantity: rng.int(0, 3000),
      occurredAt: now.toISOString(),
      // Fixed when drawn: a retry keeps the same content.
      reservationId:
        rng.next() < 0.5 && reservationIds.length > 0
          ? reservationIds[rng.int(0, reservationIds.length - 1)]!
          : null,
    };
  }
  if (roll < 0.85) {
    return { kind: 'read' };
  }
  return { kind: 'travel', days: rng.int(1, 10) };
}

async function run(seed: number) {
  const rng = random(seed);
  const context = await world();
  const operations: Operation[] = [];
  const sent: Extract<Operation, { kind: 'usage' }>[] = [];
  const reservationIds: string[] = [];
  for (let step = 0; step < STEPS; step += 1) {
    const now = context.clock();
    const operation = pick(rng, step, now, sent, reservationIds);
    operations.push(operation);
    // Sequential by nature: each operation sees the state left by the previous one.
    // oxlint-disable no-await-in-loop
    // Lazy renewal and expiry happen first; only then may the reservation itself be judged.
    if (['reserve', 'settle', 'release'].includes(operation.kind)) {
      await context.read.execute({ organizationId: 'org_1' });
    }
    const grantsBefore = JSON.stringify([...context.store.grants.values()]);
    const ledgerBefore = context.store.ledger.length;
    let reserved = false;
    switch (operation.kind) {
      case 'reserve':
        try {
          const { reservation } = await context.reserve.execute({
            apiKeyId: 'key_core',
            organizationId: 'org_1',
            amount: operation.credits,
            idempotencyKey: operation.key,
          });
          reservationIds.push(reservation.id);
          reserved = true;
        } catch (error) {
          if (!(error instanceof InsufficientCreditsError)) {
            throw error;
          }
        }
        break;
      case 'settle':
      case 'release': {
        const reservationId = reservationIds[operation.index];
        if (reservationId) {
          try {
            await context[operation.kind].execute({
              apiKeyId: 'key_core',
              organizationId: 'org_1',
              reservationId,
            });
          } catch (error) {
            if (!(error instanceof ReservationClosedError)) {
              throw error;
            }
          }
        }
        break;
      }
      case 'allocation': {
        const end = new Date(now.getTime() + operation.days * DAY);
        context.allocations.credits.push({
          id: `alc_${step}`,
          amount: operation.credits,
          periodStart: now,
          periodEnd: end,
          expiresAt: end,
        });
        break;
      }
      case 'grant':
        await context.grant.execute({
          organizationId: 'org_1',
          credits: operation.credits,
          reason: 'Gesture',
          expiresAt:
            operation.expiresInDays === null
              ? null
              : new Date(now.getTime() + operation.expiresInDays * DAY),
        });
        break;
      case 'usage':
        try {
          await context.record.execute({
            apiKeyId: 'key_core',
            id: operation.id,
            organizationId: 'org_1',
            occurredAt: new Date(operation.occurredAt),
            items: [{ meter: 'llm.tokens', quantity: operation.quantity, dimensions: {} }],
            reservationId: operation.reservationId,
          });
          if (!sent.includes(operation)) {
            sent.push(operation);
          }
        } catch (error) {
          // A settled, released or expired reservation accepts no new event.
          if (!(error instanceof ReservationClosedError) || sent.includes(operation)) {
            throw error;
          }
        }
        break;
      case 'read':
        await context.read.execute({ organizationId: 'org_1' });
        break;
      case 'travel':
        context.travel(operation.days);
        break;
    }
    const grants = [...context.store.grants.values()].map((state) => CreditGrant.restore(state));
    const debt = context.store.debts.get('org_1') ?? 0;
    const remaining = grants.reduce((sum, grant) => sum + grant.remainingMicro, 0);
    const spendable = grants
      .filter((grant) => grant.isSpendable(context.clock()))
      .reduce((sum, grant) => sum + grant.remainingMicro, 0);
    const ledger = context.store.ledger.reduce((sum, entry) => sum + entry.amountMicro, 0);
    const report = () =>
      JSON.stringify(
        {
          seed,
          step,
          operations,
          remaining,
          spendable,
          debt,
          ledger,
          events: context.store.events.length,
        },
        null,
        1,
      );
    expect(remaining - debt, `Σ remaining − debt ≠ Σ ledger\n${report()}`).toBe(ledger);
    expect(
      grants.every((grant) => grant.remainingMicro >= 0) && debt >= 0,
      `negative balance\n${report()}`,
    ).toBe(true);
    // Reservations are authorizations: they never move grants or the ledger.
    if (['reserve', 'settle', 'release'].includes(operation.kind)) {
      expect(JSON.stringify([...context.store.grants.values()]), `grants moved\n${report()}`).toBe(
        grantsBefore,
      );
      expect(context.store.ledger.length, `ledger moved\n${report()}`).toBe(ledgerBefore);
    }
    const held = [...context.store.reservations.values()]
      .map((state) => CreditReservation.restore(state).heldMicro(context.clock()))
      .reduce((sum, value) => sum + value, 0);
    expect(held >= 0, `negative hold\n${report()}`).toBe(true);
    // A granted reservation never oversubscribes the available credits.
    if (reserved) {
      expect(remaining - debt - held >= 0, `oversubscribed\n${report()}`).toBe(true);
    }
    // Debt only exists once every spendable credit is used: new credits repay it first.
    expect(debt === 0 || spendable === 0, `debt next to spendable credits\n${report()}`).toBe(true);
  }
  // Each event id is recorded once, whatever the retries.
  expect(context.store.events.length).toBe(sent.length);
}

describe('credits ledger (property)', () => {
  it(`keeps the ledger and reservation invariants over ${SEEDS} random runs`, async () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await run(seed);
    }
  });
});
