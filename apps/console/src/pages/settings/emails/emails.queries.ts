import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, post, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { EMAIL_API, EMAIL_SETTINGS_KEY, EMAIL_TEMPLATES_KEY } from './emails.constants';
import type {
  EmailSettings,
  EmailSettingsInput,
  EmailTemplate,
  EmailTemplateContent,
} from './emails.types';

// The instance's SMTP settings and email templates (libs/domains/notifications): read by every
// role, changed and tested by owners and admins.

function templatePath(type: string, locale: string): string {
  return `${EMAIL_API.templates}/${encodeURIComponent(type)}/${encodeURIComponent(locale)}`;
}

export function useEmailSettings() {
  return useQuery({
    queryKey: EMAIL_SETTINGS_KEY,
    queryFn: () => get<EmailSettings>(EMAIL_API.settings),
  });
}

export function useSaveEmailSettings() {
  return useMutation({
    mutationFn: (input: EmailSettingsInput) => put<EmailSettings>(EMAIL_API.settings, input),
    onSuccess: (settings) => queryClient.setQueryData(EMAIL_SETTINGS_KEY, settings),
  });
}

// Sent at once with the stored settings: accepted by the server means sent, not delivered.
export function useSendTestEmail() {
  return useMutation({
    mutationFn: (to: string) => post<void>(EMAIL_API.test, { to }),
  });
}

export function useEmailTemplates() {
  return useQuery({
    queryKey: EMAIL_TEMPLATES_KEY,
    queryFn: () =>
      get<{ items: EmailTemplate[] }>(EMAIL_API.templates).then((answer) => answer.items),
  });
}

export function useEmailTemplate(type: string, locale: string) {
  return useQuery({
    queryKey: [...EMAIL_TEMPLATES_KEY, type, locale],
    queryFn: () => get<EmailTemplate>(templatePath(type, locale)),
  });
}

export function useSaveEmailTemplate(type: string, locale: string) {
  return useMutation({
    mutationFn: (content: EmailTemplateContent) =>
      put<EmailTemplate>(templatePath(type, locale), content),
    onSuccess: (template) => {
      queryClient.setQueryData([...EMAIL_TEMPLATES_KEY, type, locale], template);
      void queryClient.invalidateQueries({ queryKey: EMAIL_TEMPLATES_KEY, exact: true });
    },
  });
}

// The built-in text applies again; a language without one has no template left.
export function useResetEmailTemplate(type: string, locale: string) {
  return useMutation({
    mutationFn: () => del<void>(templatePath(type, locale)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: EMAIL_TEMPLATES_KEY }),
  });
}
