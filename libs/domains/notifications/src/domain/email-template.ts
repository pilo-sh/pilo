import {
  EMAIL_TYPE_VARIABLES,
  HTML_BODY_MAX_LENGTH,
  HTML_ESCAPES,
  LINE_BREAK_PATTERN,
  LOCALE_PATTERN,
  SUBJECT_MAX_LENGTH,
  TEMPLATE_VARIABLE_PATTERN,
  TEXT_BODY_MAX_LENGTH,
} from './notifications.constants.js';
import type {
  EmailTemplateContent,
  EmailTemplateState,
  EmailType,
  EmailVariables,
} from './notifications.types.js';
import { EmailTemplateInvalidError } from './errors.js';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function fill(template: string, variables: EmailVariables, escape: (value: string) => string) {
  return template.replace(TEMPLATE_VARIABLE_PATTERN, (_match, name: string) =>
    escape(variables[name] ?? ''),
  );
}

function usedVariables(content: EmailTemplateContent): string[] {
  return [content.subject, content.text, content.html].flatMap((part) =>
    [...part.matchAll(TEMPLATE_VARIABLE_PATTERN)].map((match) => match[1] ?? ''),
  );
}

// Renders `{{variable}}` placeholders. HTML values are escaped; the subject stays on one line
// so a variable can never inject an email header.
export function renderEmailTemplate(
  content: EmailTemplateContent,
  variables: EmailVariables,
): EmailTemplateContent {
  return {
    subject: fill(content.subject, variables, (value) => value.replace(/[\r\n]+/g, ' ')),
    text: fill(content.text, variables, (value) => value),
    html: fill(content.html, variables, escapeHtml),
  };
}

export function assertTemplateContent(type: EmailType, content: EmailTemplateContent): void {
  if (content.subject.trim().length === 0 || content.subject.length > SUBJECT_MAX_LENGTH) {
    throw new EmailTemplateInvalidError(
      `subject must contain between 1 and ${SUBJECT_MAX_LENGTH} characters`,
    );
  }
  if (LINE_BREAK_PATTERN.test(content.subject)) {
    throw new EmailTemplateInvalidError('subject must fit on one line');
  }
  if (content.text.trim().length === 0 || content.text.length > TEXT_BODY_MAX_LENGTH) {
    throw new EmailTemplateInvalidError(
      `text must contain between 1 and ${TEXT_BODY_MAX_LENGTH} characters`,
    );
  }
  if (content.html.trim().length === 0 || content.html.length > HTML_BODY_MAX_LENGTH) {
    throw new EmailTemplateInvalidError(
      `html must contain between 1 and ${HTML_BODY_MAX_LENGTH} characters`,
    );
  }
  const allowed: readonly string[] = EMAIL_TYPE_VARIABLES[type];
  const unknown = usedVariables(content).filter((name) => !allowed.includes(name));
  if (unknown.length > 0) {
    throw new EmailTemplateInvalidError(
      `Unknown variables for ${type}: ${[...new Set(unknown)].join(', ')} (allowed: ${allowed.join(', ')})`,
    );
  }
}

// An instance override of a built-in template, managed through the admin API.
export class EmailTemplate {
  private constructor(private readonly state: EmailTemplateState) {}

  static define(input: {
    type: EmailType;
    locale: string;
    content: EmailTemplateContent;
    now: Date;
  }): EmailTemplate {
    if (!LOCALE_PATTERN.test(input.locale)) {
      throw new EmailTemplateInvalidError(`Invalid locale "${input.locale}"`);
    }
    assertTemplateContent(input.type, input.content);
    return new EmailTemplate({
      type: input.type,
      locale: input.locale,
      ...input.content,
      updatedAt: input.now,
    });
  }

  static restore(state: EmailTemplateState): EmailTemplate {
    return new EmailTemplate({ ...state });
  }

  get content(): EmailTemplateContent {
    return { subject: this.state.subject, text: this.state.text, html: this.state.html };
  }

  toState(): EmailTemplateState {
    return { ...this.state };
  }
}
