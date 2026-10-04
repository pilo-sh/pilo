import type { EmailTemplateContent, EmailType } from './notifications.types.js';

// Built-in templates, used until the instance overrides them through the admin API.
export const DEFAULT_EMAIL_TEMPLATES: Record<EmailType, Record<string, EmailTemplateContent>> = {
  contact_message_received: {
    en: {
      subject: 'New contact message from {{email}}',
      text: 'New message from the contact form.\n\nName: {{name}}\nEmail: {{email}}\nTopic: {{topic}}\n\n{{message}}\n',
      html: '<p>New message from the contact form.</p><p><strong>Name:</strong> {{name}}<br><strong>Email:</strong> {{email}}<br><strong>Topic:</strong> {{topic}}</p><p style="white-space:pre-line">{{message}}</p>',
    },
    fr: {
      subject: 'Nouveau message de contact de {{email}}',
      text: 'Nouveau message reçu via le formulaire de contact.\n\nNom : {{name}}\nEmail : {{email}}\nSujet : {{topic}}\n\n{{message}}\n',
      html: '<p>Nouveau message reçu via le formulaire de contact.</p><p><strong>Nom :</strong> {{name}}<br><strong>Email :</strong> {{email}}<br><strong>Sujet :</strong> {{topic}}</p><p style="white-space:pre-line">{{message}}</p>',
    },
  },
};
