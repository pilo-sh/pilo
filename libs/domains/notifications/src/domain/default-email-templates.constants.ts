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
  email_verification_code: {
    en: {
      subject: 'Your verification code: {{code}}',
      text: 'Hello {{firstName}},\n\nYour verification code is {{code}}. It expires in {{expiresInMinutes}} minutes.\n\nIf you did not ask for it, you can ignore this email.\n',
      html: '<p>Hello {{firstName}},</p><p>Your verification code is <strong style="font-size:20px;letter-spacing:4px">{{code}}</strong>.<br>It expires in {{expiresInMinutes}} minutes.</p><p>If you did not ask for it, you can ignore this email.</p>',
    },
    fr: {
      subject: 'Votre code de vérification : {{code}}',
      text: "Bonjour {{firstName}},\n\nVotre code de vérification est {{code}}. Il expire dans {{expiresInMinutes}} minutes.\n\nSi vous ne l'avez pas demandé, ignorez cet email.\n",
      html: '<p>Bonjour {{firstName}},</p><p>Votre code de vérification est <strong style="font-size:20px;letter-spacing:4px">{{code}}</strong>.<br>Il expire dans {{expiresInMinutes}} minutes.</p><p>Si vous ne l\'avez pas demandé, ignorez cet email.</p>',
    },
  },
  password_reset: {
    en: {
      subject: 'Reset your password',
      text: 'Hello {{firstName}},\n\nTo choose a new password, open this link (valid {{expiresInMinutes}} minutes):\n{{resetUrl}}\n\nIf you did not ask for it, ignore this email: your password stays the same.\n',
      html: '<p>Hello {{firstName}},</p><p>To choose a new password, open this link (valid {{expiresInMinutes}} minutes):</p><p><a href="{{resetUrl}}">Choose a new password</a></p><p>If you did not ask for it, ignore this email: your password stays the same.</p>',
    },
    fr: {
      subject: 'Réinitialisez votre mot de passe',
      text: "Bonjour {{firstName}},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable {{expiresInMinutes}} minutes) :\n{{resetUrl}}\n\nSi vous ne l'avez pas demandé, ignorez cet email : votre mot de passe ne change pas.\n",
      html: '<p>Bonjour {{firstName}},</p><p>Pour choisir un nouveau mot de passe, ouvrez ce lien (valable {{expiresInMinutes}} minutes) :</p><p><a href="{{resetUrl}}">Choisir un nouveau mot de passe</a></p><p>Si vous ne l\'avez pas demandé, ignorez cet email : votre mot de passe ne change pas.</p>',
    },
  },
};
