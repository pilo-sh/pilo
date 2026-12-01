import type { CreditGrant } from './credit-grant.js';
import { addMicro } from './micro.js';

// Spending order: the grants expiring first, those without expiry last, oldest first.
function spendingOrder(a: CreditGrant, b: CreditGrant): number {
  if (a.expiresAt?.getTime() !== b.expiresAt?.getTime()) {
    if (a.expiresAt === null) {
      return 1;
    }
    if (b.expiresAt === null) {
      return -1;
    }
    return a.expiresAt.getTime() - b.expiresAt.getTime();
  }
  return a.grantedAt.getTime() - b.grantedAt.getTime();
}

// An organization's credits: its grants and its debt. Invariant: Σ remaining − debt equals the
// sum of the ledger (docs/USAGE.md → Ledger).
export class CreditAccount {
  constructor(
    private readonly grants: CreditGrant[],
    private debt: number,
  ) {}

  // Records a consumption: taken from the grants expiring first; what is missing becomes
  // debt. Consumption already happened, so it is never refused.
  consume(
    amount: number,
    now: Date,
  ): { taken: { grant: CreditGrant; amount: number }[]; debtAdded: number } {
    let rest = amount;
    const taken: { grant: CreditGrant; amount: number }[] = [];
    for (const grant of this.grants
      .filter((candidate) => candidate.isSpendable(now))
      .toSorted(spendingOrder)) {
      if (rest === 0) {
        break;
      }
      const part = grant.take(rest);
      taken.push({ grant, amount: part });
      rest -= part;
    }
    this.debt = addMicro(this.debt, rest, 'The debt');
    return { taken, debtAdded: rest };
  }

  // A new grant pays the debt first. The balance it leaves must stay representable.
  receive(grant: CreditGrant): number {
    this.grants.reduce(
      (sum, held) => addMicro(sum, held.remainingMicro, 'The balance after this grant'),
      grant.remainingMicro,
    );
    const repaid = grant.take(this.debt);
    this.debt -= repaid;
    this.grants.push(grant);
    return repaid;
  }

  // Grants past their expiry lose their remaining credits; returns them with the amount lost.
  expire(now: Date): { grant: CreditGrant; amount: number }[] {
    return this.grants
      .filter((grant) => grant.isExpired(now))
      .map((grant) => ({ grant, amount: grant.take(grant.remainingMicro) }));
  }

  available(now: Date): number {
    const spendable = this.grants
      .filter((grant) => grant.isSpendable(now))
      .reduce((sum, grant) => addMicro(sum, grant.remainingMicro, 'The balance'), 0);
    return spendable - this.debt;
  }

  // The next grants to expire with credits left: when, and how many credits they still hold.
  nextExpiry(now: Date): { at: Date; amountMicro: number } | null {
    const expiring = this.grants.filter(
      (grant) => grant.isSpendable(now) && grant.expiresAt !== null,
    );
    const first = Math.min(...expiring.map((grant) => grant.expiresAt!.getTime()));
    if (!Number.isFinite(first)) {
      return null;
    }
    return {
      at: new Date(first),
      amountMicro: expiring
        .filter((grant) => grant.expiresAt!.getTime() === first)
        .reduce((sum, grant) => addMicro(sum, grant.remainingMicro, 'The expiring credits'), 0),
    };
  }

  get debtMicro(): number {
    return this.debt;
  }
}
