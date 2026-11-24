import { EMAIL_SAMPLE_VALUES, HTML_ESCAPES, TEMPLATE_VARIABLE_PATTERN } from '~/console.constants';
import type { EmailTemplateContent } from '~/console.types';

// The placeholders a template uses that its type does not accept: the API refuses them.
export function unknownVariables(content: EmailTemplateContent, allowed: string[]): string[] {
  const used = [content.subject, content.text, content.html].flatMap((part) =>
    [...part.matchAll(TEMPLATE_VARIABLE_PATTERN)].map((match) => match[1] ?? ''),
  );
  return [...new Set(used.filter((name) => !allowed.includes(name)))];
}

// A template's HTML with sample values, escaped as the API escapes the real ones.
export function previewHtml(html: string): string {
  return html.replace(TEMPLATE_VARIABLE_PATTERN, (_match, name: string) =>
    (EMAIL_SAMPLE_VALUES[name] ?? name).replace(
      /[&<>"']/g,
      (character) => HTML_ESCAPES[character] ?? character,
    ),
  );
}
