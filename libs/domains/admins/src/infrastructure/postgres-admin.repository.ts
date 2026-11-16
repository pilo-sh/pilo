import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { AdminRepository } from '../application/admins.types.js';
import type { Admin } from '../domain/admin.js';
import { toAdmin, toAdminRow } from './admin-rows.js';
import { admins } from './admins.schema.js';

export class PostgresAdminRepository implements AdminRepository {
  constructor(private readonly db: Database) {}

  async hasAny(): Promise<boolean> {
    const rows = await this.db.select({ id: admins.id }).from(admins).limit(1);
    return rows.length > 0;
  }

  async list(): Promise<Admin[]> {
    const rows = await this.db.select().from(admins).orderBy(asc(admins.createdAt), asc(admins.id));
    return rows.map(toAdmin);
  }

  async insert(admin: Admin): Promise<boolean> {
    const inserted = await this.db
      .insert(admins)
      .values(toAdminRow(admin))
      .onConflictDoNothing({ target: admins.email })
      .returning({ id: admins.id });
    return inserted.length > 0;
  }

  async findById(id: string): Promise<Admin | null> {
    const [row] = await this.db.select().from(admins).where(eq(admins.id, id));
    return row ? toAdmin(row) : null;
  }

  async findByEmail(email: string): Promise<Admin | null> {
    const [row] = await this.db.select().from(admins).where(eq(admins.email, email));
    return row ? toAdmin(row) : null;
  }

  async save(admin: Admin): Promise<void> {
    const { id, ...values } = toAdminRow(admin);
    await this.db
      .insert(admins)
      .values({ id, ...values })
      .onConflictDoUpdate({ target: admins.id, set: values });
  }
}
