import { withoutApplication } from '@pilo/database';
import { desc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { CheckoutLinkRepository } from '../application/billing.types.js';
import { CheckoutLink } from '../domain/checkout-link.js';
import { billingCheckoutLinks } from './billing.schema.js';

export class PostgresCheckoutLinkRepository implements CheckoutLinkRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<CheckoutLink[]> {
    const rows = await this.db
      .select()
      .from(billingCheckoutLinks)
      .orderBy(desc(billingCheckoutLinks.createdAt), desc(billingCheckoutLinks.id));
    return rows.map((row) => CheckoutLink.restore(withoutApplication(row)));
  }

  async find(id: string): Promise<CheckoutLink | null> {
    const [row] = await this.db
      .select()
      .from(billingCheckoutLinks)
      .where(eq(billingCheckoutLinks.id, id));
    return row ? CheckoutLink.restore(withoutApplication(row)) : null;
  }

  async findByToken(token: string): Promise<CheckoutLink | null> {
    const [row] = await this.db
      .select()
      .from(billingCheckoutLinks)
      .where(eq(billingCheckoutLinks.token, token));
    return row ? CheckoutLink.restore(withoutApplication(row)) : null;
  }

  async insert(link: CheckoutLink): Promise<void> {
    await this.db.insert(billingCheckoutLinks).values(link.toState());
  }

  async save(link: CheckoutLink): Promise<void> {
    const { id, ...state } = link.toState();
    await this.db.update(billingCheckoutLinks).set(state).where(eq(billingCheckoutLinks.id, id));
  }
}
