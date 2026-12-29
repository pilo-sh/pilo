import { toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import {
  EMAIL_MAX_LENGTH,
  EMAIL_TYPES,
  FROM_NAME_MAX_LENGTH,
  HTML_BODY_MAX_LENGTH,
  LOCALE_PATTERN,
  OPERATOR_NOTIFICATION_EVENTS,
  SMTP_PASSWORD_MAX_LENGTH,
  SMTP_PORT_MAX,
  SMTP_PORT_MIN,
  SMTP_USERNAME_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  TEXT_BODY_MAX_LENGTH,
} from '../../domain/notifications.constants.js';

export const updateEmailSettingsSchema = z.strictObject({
  smtpHost: z.string().min(1).meta({ example: 'smtp.example.com' }),
  smtpPort: z.number().int().min(SMTP_PORT_MIN).max(SMTP_PORT_MAX).meta({ example: 587 }),
  smtpSecure: z
    .boolean()
    .meta({ description: 'true: TLS from the start (port 465); false: STARTTLS if offered.' }),
  smtpUsername: z.string().min(1).max(SMTP_USERNAME_MAX_LENGTH).nullable(),
  smtpPassword: z.string().min(1).max(SMTP_PASSWORD_MAX_LENGTH).nullable().optional().meta({
    description: 'Write-only. Omit to keep the stored password, null to remove it.',
  }),
  fromAddress: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'hello@example.com' }),
  fromName: z.string().max(FROM_NAME_MAX_LENGTH).nullable().meta({ example: 'Acme' }),
  defaultLocale: z
    .string()
    .regex(LOCALE_PATTERN)
    .meta({ description: 'Locale used when an email has none.', example: 'fr' }),
});

export const emailSettingsResponseSchema = z.object({
  configured: z.boolean(),
  smtpHost: z.string().nullable(),
  smtpPort: z.number().nullable(),
  smtpSecure: z.boolean().nullable(),
  smtpUsername: z.string().nullable(),
  smtpPasswordSet: z.boolean().meta({ description: 'The password itself is never returned.' }),
  fromAddress: z.string().nullable(),
  fromName: z.string().nullable(),
  defaultLocale: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

export const sendTestEmailSchema = z.strictObject({
  to: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'founder@example.com' }),
});

export const sendEmailSchema = z.strictObject({
  to: z
    .email()
    .max(EMAIL_MAX_LENGTH)
    .meta({ description: 'One person.', example: 'ada@example.com' }),
  subject: z.string().min(1).max(SUBJECT_MAX_LENGTH).meta({ example: 'Your weekly report' }),
  text: z
    .string()
    .min(1)
    .max(TEXT_BODY_MAX_LENGTH)
    .meta({ description: 'Shown by mail programs without HTML.', example: 'Sales: 12' }),
  html: z
    .string()
    .min(1)
    .max(HTML_BODY_MAX_LENGTH)
    .meta({ description: 'Sent as it is: escape what people typed.', example: '<p>Sales: 12</p>' }),
});

export const emailTemplateBodySchema = z.strictObject({
  subject: z.string().min(1).max(SUBJECT_MAX_LENGTH).meta({ example: 'New message from {{name}}' }),
  text: z.string().min(1).max(TEXT_BODY_MAX_LENGTH),
  html: z.string().min(1).max(HTML_BODY_MAX_LENGTH),
});

export const emailTemplateResponseSchema = z.object({
  type: z.enum(EMAIL_TYPES),
  locale: z.string(),
  subject: z.string(),
  text: z.string(),
  html: z.string(),
  customized: z
    .boolean()
    .meta({ description: 'true when the instance overrides the built-in template.' }),
  updatedAt: z.iso.datetime().nullable(),
  variables: z.array(z.string()).meta({
    description: 'The `{{variable}}` placeholders this type accepts; any other is refused.',
  }),
});

export const emailTemplateListResponseSchema = z.object({
  items: z.array(emailTemplateResponseSchema),
});

// The sales events the signed-in admin is told about by email (#544).
const operatorEventsDescription =
  'One boolean per sales event, named as its webhook event: true sends an email to the signed-in admin when it happens in the application.';

export const operatorNotificationsResponseSchema = z.object({
  events: z
    .object(
      Object.fromEntries(
        OPERATOR_NOTIFICATION_EVENTS.map((event) => [event, z.boolean()]),
      ) as Record<(typeof OPERATOR_NOTIFICATION_EVENTS)[number], z.ZodBoolean>,
    )
    .meta({ description: operatorEventsDescription }),
});

export const updateOperatorNotificationsSchema = z.strictObject({
  events: z
    .strictObject(
      Object.fromEntries(
        OPERATOR_NOTIFICATION_EVENTS.map((event) => [event, z.boolean().optional()]),
      ) as Record<(typeof OPERATOR_NOTIFICATION_EVENTS)[number], z.ZodOptional<z.ZodBoolean>>,
    )
    .meta({ description: `${operatorEventsDescription} Those left out keep their value.` }),
});

export const UPDATE_EMAIL_SETTINGS_OPENAPI = toOpenApiSchema(updateEmailSettingsSchema, 'input');
export const EMAIL_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(emailSettingsResponseSchema);
export const SEND_TEST_EMAIL_OPENAPI = toOpenApiSchema(sendTestEmailSchema, 'input');
export const SEND_EMAIL_OPENAPI = toOpenApiSchema(sendEmailSchema, 'input');
export const EMAIL_TEMPLATE_BODY_OPENAPI = toOpenApiSchema(emailTemplateBodySchema, 'input');
export const EMAIL_TEMPLATE_RESPONSE_OPENAPI = toOpenApiSchema(emailTemplateResponseSchema);
export const EMAIL_TEMPLATE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  emailTemplateListResponseSchema,
);
export const OPERATOR_NOTIFICATIONS_RESPONSE_OPENAPI = toOpenApiSchema(
  operatorNotificationsResponseSchema,
);
export const UPDATE_OPERATOR_NOTIFICATIONS_OPENAPI = toOpenApiSchema(
  updateOperatorNotificationsSchema,
  'input',
);
