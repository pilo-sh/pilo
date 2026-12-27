import { and, desc, eq, gte, isNotNull, lt, sql } from 'drizzle-orm';
import { type Database, type DatabaseTransaction, Keyset, withTenantContext } from '@pilo/database';
import { isDayKey, type Positioned } from '@pilo/pagination';
import type {
  CreditsStore,
  OrganizationCredits,
  UsageGrouping,
  UsageReportRow,
} from '../application/usage.types.js';
import { DAY_IN_MS } from '../application/usage.constants.js';
import { assertSafeMicro } from '../domain/micro.js';
import type { CreditGrantState } from '../domain/usage.types.js';
import { NO_PROJECT } from './usage.constants.js';
import type { UsageEvent, UsageEventWriter } from './usage.types.js';
import { toEvent, toGrant, toLedgerEntry, toReservation } from './usage.mapping.js';
import {
  creditGrants,
  creditLedger,
  creditReservations,
  usageAccounts,
  usageDailyAggregates,
  usageEvents,
} from './usage.schema.js';

// A grant in the organization's activity, without the admin's free-text reason.
function creditsGranted(grant: CreditGrantState): UsageEvent {
  return {
    type: 'credits.granted',
    data: {
      organizationId: grant.organizationId,
      grantId: grant.id,
      origin: grant.origin,
      allocationId: grant.allocationId,
      amountMicro: grant.amountMicro,
      expiresAt: grant.expiresAt?.toISOString() ?? null,
    },
    occurredAt: grant.grantedAt,
  };
}

function day(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class PostgresCreditsStore implements CreditsStore {
  constructor(
    private readonly db: Database,
    private readonly events: UsageEventWriter,
  ) {}

  // Organization context, and a transaction-scoped advisory lock on the organization's credits.
  forOrganization<T>(
    organizationId: string,
    work: (credits: OrganizationCredits) => Promise<T>,
  ): Promise<T> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`usage:${organizationId}`}, 0))`,
      );
      return work(this.credits(tx, organizationId));
    });
  }

  private credits(tx: DatabaseTransaction, organizationId: string): OrganizationCredits {
    return {
      grants: async () =>
        (
          await tx
            .select()
            .from(creditGrants)
            .where(eq(creditGrants.organizationId, organizationId))
        ).map(toGrant),
      debtMicro: async () => {
        const [row] = await tx
          .select({ debtMicro: usageAccounts.debtMicro })
          .from(usageAccounts)
          .where(eq(usageAccounts.organizationId, organizationId));
        return row?.debtMicro ?? 0;
      },
      importedAllocationIds: async () => {
        const rows = await tx
          .select({ allocationId: creditGrants.allocationId })
          .from(creditGrants)
          .where(
            and(
              eq(creditGrants.organizationId, organizationId),
              isNotNull(creditGrants.allocationId),
            ),
          );
        return new Set(rows.map((row) => row.allocationId!));
      },
      insertGrant: async (grant) => {
        const state = grant.toState();
        await tx.insert(creditGrants).values(state);
        await this.events.record(tx, [creditsGranted(state)]);
      },
      saveGrant: async (grant) => {
        const { id, remainingMicro } = grant.toState();
        await tx.update(creditGrants).set({ remainingMicro }).where(eq(creditGrants.id, id));
      },
      setDebt: async (debtMicro) => {
        const values = { debtMicro, updatedAt: new Date() };
        await tx
          .insert(usageAccounts)
          .values({ organizationId, ...values })
          .onConflictDoUpdate({ target: usageAccounts.organizationId, set: values });
      },
      appendLedger: async (entries) => {
        if (entries.length > 0) {
          await tx.insert(creditLedger).values(entries);
        }
      },
      findEvent: async (source, externalId) => {
        const [row] = await tx
          .select()
          .from(usageEvents)
          .where(and(eq(usageEvents.source, source), eq(usageEvents.externalId, externalId)));
        return row ? toEvent(row) : null;
      },
      insertEvent: async (event) => {
        const inserted = await tx
          .insert(usageEvents)
          .values(event.toState())
          .onConflictDoNothing({
            target: [usageEvents.applicationId, usageEvents.source, usageEvents.externalId],
          })
          .returning({ id: usageEvents.id });
        return inserted.length > 0;
      },
      pendingReservations: async () =>
        (
          await tx
            .select()
            .from(creditReservations)
            .where(
              and(
                eq(creditReservations.organizationId, organizationId),
                eq(creditReservations.status, 'PENDING'),
              ),
            )
        ).map(toReservation),
      findReservation: async (id) => {
        const [row] = await tx
          .select()
          .from(creditReservations)
          .where(
            and(
              eq(creditReservations.organizationId, organizationId),
              eq(creditReservations.id, id),
            ),
          );
        return row ? toReservation(row) : null;
      },
      findReservationByKey: async (sourceKey, idempotencyKey) => {
        const [row] = await tx
          .select()
          .from(creditReservations)
          .where(
            and(
              eq(creditReservations.sourceKey, sourceKey),
              eq(creditReservations.idempotencyKey, idempotencyKey),
            ),
          );
        return row ? toReservation(row) : null;
      },
      insertReservation: async (reservation) => {
        const inserted = await tx
          .insert(creditReservations)
          .values(reservation.toState())
          .onConflictDoNothing()
          .returning({ id: creditReservations.id });
        return inserted.length > 0;
      },
      saveReservation: async (reservation) => {
        const { id, ...state } = reservation.toState();
        await tx.update(creditReservations).set(state).where(eq(creditReservations.id, id));
      },
      addToAggregates: async (event) => {
        const state = event.toState();
        for (const item of state.items) {
          // oxlint-disable-next-line no-await-in-loop -- one upsert per line, same transaction
          await tx
            .insert(usageDailyAggregates)
            .values({
              organizationId,
              day: day(state.occurredAt),
              meter: item.meter,
              projectKey: state.projectId ?? NO_PROJECT,
              quantityMicro: item.quantityMicro,
              costMicro: item.costMicro,
              lines: 1,
            })
            .onConflictDoUpdate({
              target: [
                usageDailyAggregates.organizationId,
                usageDailyAggregates.day,
                usageDailyAggregates.meter,
                usageDailyAggregates.projectKey,
              ],
              set: {
                quantityMicro: sql`${usageDailyAggregates.quantityMicro} + excluded.quantity_micro`,
                costMicro: sql`${usageDailyAggregates.costMicro} + excluded.cost_micro`,
                lines: sql`${usageDailyAggregates.lines} + 1`,
              },
            });
        }
      },
      // Costs must stay exact; quantity totals beyond the safe range only lose sub-unit
      // precision in reports.
      usageSince: async (since) => {
        const [total] = await tx
          .select({ costMicro: sql<string>`coalesce(sum(${usageEvents.costMicro}), 0)` })
          .from(usageEvents)
          .where(
            and(eq(usageEvents.organizationId, organizationId), gte(usageEvents.occurredAt, since)),
          );
        const rows = await tx.execute<{ meter: string; quantity_micro: string }>(sql`
          select item->>'meter' as meter, sum((item->>'quantityMicro')::bigint) as quantity_micro
          from ${usageEvents}, jsonb_array_elements(${usageEvents.items}) as item
          where ${usageEvents.organizationId} = ${organizationId} and ${usageEvents.occurredAt} >= ${since}
          group by 1`);
        return {
          costMicro: assertSafeMicro(
            Number(total?.costMicro ?? 0),
            'The consumption of the period',
          ),
          quantityMicroByMeter: new Map(
            rows.rows.map((row) => [row.meter, Number(row.quantity_micro)]),
          ),
        };
      },
      ledger: async (limit, before) => {
        const rows = await tx
          .select()
          .from(creditLedger)
          .where(
            and(
              eq(creditLedger.organizationId, organizationId),
              before ? lt(creditLedger.createdAt, before) : undefined,
            ),
          )
          .orderBy(desc(creditLedger.createdAt), desc(creditLedger.id))
          .limit(limit);
        return rows.map(toLedgerEntry);
      },
      recentEvents: async (limit, before) => {
        const rows = await tx
          .select()
          .from(usageEvents)
          .where(
            and(
              eq(usageEvents.organizationId, organizationId),
              before ? lt(usageEvents.recordedAt, before) : undefined,
            ),
          )
          .orderBy(desc(usageEvents.recordedAt), desc(usageEvents.id))
          .limit(limit);
        return rows.map((row) => toEvent(row).toState());
      },
      reportPage: async (
        from,
        to,
        groupBy: UsageGrouping,
        request,
      ): Promise<Positioned<UsageReportRow>[]> => {
        const key = {
          day: usageDailyAggregates.day,
          meter: usageDailyAggregates.meter,
          project: usageDailyAggregates.projectKey,
        }[groupBy];
        // The groups in the order of their key, which is also what names them: the groups after
        // a key are aggregated, never the ones before.
        const byKey = new Keyset([{ column: key, kind: groupBy === 'day' ? 'day' : 'text' }]);
        const inPeriod = and(
          eq(usageDailyAggregates.organizationId, organizationId),
          gte(usageDailyAggregates.day, day(from)),
          // Every UTC day the period touches.
          lt(usageDailyAggregates.day, day(new Date(to.getTime() + DAY_IN_MS - 1))),
        );
        const rows = await byKey.read(request, {
          // A cursor of the API 0.4.0 names a group by its key.
          locate: async (id) => {
            if (groupBy === 'day' && !isDayKey(id)) {
              return undefined;
            }
            const [found] = await tx
              .select({ position: byKey.position })
              .from(usageDailyAggregates)
              .where(and(inPeriod, eq(key, id)))
              .groupBy(key);
            return found?.position;
          },
          rows: ({ after, limit, offset }) =>
            tx
              .select({
                key,
                quantityMicro: sql<string>`sum(${usageDailyAggregates.quantityMicro})`,
                costMicro: sql<string>`sum(${usageDailyAggregates.costMicro})`,
                lines: sql<string>`sum(${usageDailyAggregates.lines})`,
                position: byKey.position,
              })
              .from(usageDailyAggregates)
              .where(and(inPeriod, after))
              .groupBy(key)
              .orderBy(...byKey.orderBy)
              .limit(limit)
              .offset(offset),
        });
        return rows.map(({ item, key: place }) => ({
          item: {
            key: item.key,
            quantityMicro: Number(item.quantityMicro),
            costMicro: assertSafeMicro(Number(item.costMicro), 'The consumption reported'),
            lines: Number(item.lines),
          },
          key: place,
        }));
      },
    };
  }
}
