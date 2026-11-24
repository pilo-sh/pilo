import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, EmailTemplate, EmailTemplateContent } from '~/console.types';

const path = (type: string, locale: string) =>
  `${ADMIN_API.emailTemplates}/${encodeURIComponent(type)}/${encodeURIComponent(locale)}`;

// The instance's email templates (libs/domains/notifications, email-admin.controller.ts): the
// built-in ones and the overrides, read by every role, changed by owners and admins. The list is
// undefined until read; saving or resetting one reads it again.
export function useEmailTemplates() {
  const templates = useState<EmailTemplate[] | undefined>('email-templates', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<ApiOutcome<{ items: EmailTemplate[] }>> {
    const answer = await call<{ items: EmailTemplate[] }>('GET', ADMIN_API.emailTemplates);
    if (answer.ok) {
      templates.value = answer.data.items;
    }
    return answer;
  }

  function read(type: string, locale: string): Promise<ApiOutcome<EmailTemplate>> {
    return call<EmailTemplate>('GET', path(type, locale));
  }

  async function save(
    type: string,
    locale: string,
    content: EmailTemplateContent,
  ): Promise<ApiOutcome<EmailTemplate>> {
    const answer = await call<EmailTemplate>('PUT', path(type, locale), content);
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  // The built-in text applies again; a language without one has no template left.
  async function reset(type: string, locale: string): Promise<ApiOutcome<void>> {
    const answer = await call<void>('DELETE', path(type, locale));
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return { templates, refresh, read, save, reset };
}
