import { routePath } from '@/app/routes';
import { ApiError } from '@/lib/api';
import {
  EMAIL_LOCALES,
  EMAIL_SAMPLE_VALUES,
  HTML_ESCAPES,
  PREVIEW_DOCUMENT_END,
  PREVIEW_DOCUMENT_START,
  SMTP_ENCRYPTION_PORTS,
  TEMPLATE_VARIABLE_PATTERN,
} from './emails.constants';
import type {
  EmailSettings,
  EmailSettingsForm,
  EmailSettingsInput,
  EmailTemplate,
  EmailTemplateContent,
} from './emails.types';

// A language by its name in the admin's language, with its code: « French (fr) ».
export function languageName(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code);
    return name && name !== code
      ? `${name.charAt(0).toUpperCase()}${name.slice(1)} (${code})`
      : code;
  } catch {
    return code;
  }
}

// English first, then by code.
export function sortLocales(locales: Iterable<string>): string[] {
  return [...new Set(locales)].toSorted((a, b) =>
    a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b),
  );
}

export function settingsForm(settings: EmailSettings): EmailSettingsForm {
  return {
    host: settings.smtpHost ?? '',
    port: String(settings.smtpPort ?? SMTP_ENCRYPTION_PORTS.starttls),
    encryption: settings.smtpSecure ? 'tls' : 'starttls',
    username: settings.smtpUsername ?? '',
    password: '',
    fromAddress: settings.fromAddress ?? '',
    fromName: settings.fromName ?? '',
    defaultLocale: settings.defaultLocale ?? EMAIL_LOCALES[0] ?? 'en',
  };
}

// Switching the encryption moves a usual port along; a port typed by hand stays.
export function portFor(form: EmailSettingsForm, encryption: EmailSettingsForm['encryption']) {
  const usual = Object.values(SMTP_ENCRYPTION_PORTS).map(String);
  return usual.includes(form.port.trim()) ? String(SMTP_ENCRYPTION_PORTS[encryption]) : form.port;
}

// The body PUT takes. Without a username, no password either; with one, an empty field keeps the
// stored one.
export function settingsInput(form: EmailSettingsForm): EmailSettingsInput {
  const username = form.username.trim();
  return {
    smtpHost: form.host.trim(),
    smtpPort: Number(form.port.trim()),
    smtpSecure: form.encryption === 'tls',
    smtpUsername: username || null,
    ...(username ? (form.password ? { smtpPassword: form.password } : {}) : { smtpPassword: null }),
    fromAddress: form.fromAddress.trim(),
    fromName: form.fromName.trim() || null,
    defaultLocale: form.defaultLocale,
  };
}

// The fields the API would refuse as missing, checked before sending.
export function settingsProblems(input: EmailSettingsInput): string[] {
  return [
    ...(input.smtpHost ? [] : ['smtpHost']),
    ...(Number.isInteger(input.smtpPort) && input.smtpPort > 0 && input.smtpPort <= 65535
      ? []
      : ['smtpPort']),
    ...(input.fromAddress ? [] : ['fromAddress']),
  ];
}

// A refusal found before calling the API, read like the API's own (errors.invalid, the fields).
export function invalidRequest(fields: string[]): ApiError {
  return new ApiError({ status: 400, code: 'INVALID_REQUEST', fields });
}

// The placeholders a template uses that its type does not accept: the API refuses them.
export function unknownVariables(content: EmailTemplateContent, allowed: readonly string[]) {
  const used = [content.subject, content.text, content.html].flatMap((part) =>
    [...part.matchAll(TEMPLATE_VARIABLE_PATTERN)].map((match) => match[1] ?? ''),
  );
  return [...new Set(used.filter((name) => !allowed.includes(name)))];
}

// A template's HTML with sample values, escaped as the API escapes the real ones, in a page of
// its own for a sandboxed frame.
export function previewDocument(html: string): string {
  const filled = html.replace(TEMPLATE_VARIABLE_PATTERN, (_match, name: string) =>
    (EMAIL_SAMPLE_VALUES[name] ?? name).replace(
      /[&<>"']/g,
      (character) => HTML_ESCAPES[character] ?? character,
    ),
  );
  return `${PREVIEW_DOCUMENT_START}${filled}${PREVIEW_DOCUMENT_END}`;
}

export function templateContent(template: EmailTemplate): EmailTemplateContent {
  return { subject: template.subject, html: template.html, text: template.text };
}

// A variable as a template writes it.
export function placeholder(variable: string): string {
  return `{{${variable}}}`;
}

// The editor of one email, in the language a row opens.
export function templateHref(row: { type: string; locale: string }): string {
  return routePath('emailTemplate', { type: row.type, locale: row.locale });
}
