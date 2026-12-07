import { withoutApplication } from '@pilo/database';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { EmailTemplateRepository } from '../application/notifications.types.js';
import { EmailTemplate } from '../domain/email-template.js';
import { assertEmailType } from '../domain/email-type.js';
import type { EmailType } from '../domain/notifications.types.js';
import { emailTemplates } from './notifications.schema.js';
import type { EmailTemplateRow } from './notifications.types.js';

function toDomain(row: EmailTemplateRow): EmailTemplate {
  return EmailTemplate.restore({ ...withoutApplication(row), type: assertEmailType(row.type) });
}

export class PostgresEmailTemplateRepository implements EmailTemplateRepository {
  constructor(private readonly db: Database) {}

  async find(type: EmailType, locale: string): Promise<EmailTemplate | null> {
    const [row] = await this.db
      .select()
      .from(emailTemplates)
      .where(and(eq(emailTemplates.type, type), eq(emailTemplates.locale, locale)));
    return row ? toDomain(row) : null;
  }

  async list(): Promise<EmailTemplate[]> {
    const rows = await this.db
      .select()
      .from(emailTemplates)
      .orderBy(asc(emailTemplates.type), asc(emailTemplates.locale));
    return rows.map(toDomain);
  }

  async save(template: EmailTemplate): Promise<void> {
    const values = template.toState();
    await this.db
      .insert(emailTemplates)
      .values(values)
      .onConflictDoUpdate({
        target: [emailTemplates.applicationId, emailTemplates.type, emailTemplates.locale],
        set: {
          subject: values.subject,
          text: values.text,
          html: values.html,
          updatedAt: values.updatedAt,
        },
      });
  }

  async delete(type: EmailType, locale: string): Promise<boolean> {
    const deleted = await this.db
      .delete(emailTemplates)
      .where(and(eq(emailTemplates.type, type), eq(emailTemplates.locale, locale)))
      .returning({ type: emailTemplates.type });
    return deleted.length > 0;
  }
}
