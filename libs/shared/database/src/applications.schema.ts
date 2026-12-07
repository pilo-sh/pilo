import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// The applications an instance serves (#324): the level above organizations. A self-hosted
// instance has the default application only, created by its migration; other applications exist
// only on Pilo's cloud, created by the SQL functions reserved for it (#325). The platform itself
// never creates one.
export const applications = pgTable(
  'applications',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Lower-case letters, digits and inner hyphens: it names the application in console paths.
    check('applications_slug_format', sql`${table.slug} ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'`),
  ],
);
