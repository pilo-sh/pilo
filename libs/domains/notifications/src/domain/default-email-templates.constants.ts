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
  password_changed: {
    en: {
      subject: 'Your password was changed',
      text: 'Hello {{firstName}},\n\nThe password of your account was just changed, and its other sessions were signed out.\n\nIf it was not you, reset your password at once and contact us.\n',
      html: '<p>Hello {{firstName}},</p><p>The password of your account was just changed, and its other sessions were signed out.</p><p>If it was not you, reset your password at once and contact us.</p>',
    },
    fr: {
      subject: 'Votre mot de passe a été changé',
      text: "Bonjour {{firstName}},\n\nLe mot de passe de votre compte vient d'être changé, et ses autres sessions ont été fermées.\n\nSi ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.\n",
      html: "<p>Bonjour {{firstName}},</p><p>Le mot de passe de votre compte vient d'être changé, et ses autres sessions ont été fermées.</p><p>Si ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.</p>",
    },
  },
  sign_in_method_linked: {
    en: {
      subject: 'You can now sign in with {{providerName}}',
      text: 'Hello {{firstName}},\n\n{{providerName}} was linked to your account: you can now sign in with it.\n\nIf it was not you, contact us at once.\n',
      html: '<p>Hello {{firstName}},</p><p><strong>{{providerName}}</strong> was linked to your account: you can now sign in with it.</p><p>If it was not you, contact us at once.</p>',
    },
    fr: {
      subject: 'Vous pouvez maintenant vous connecter avec {{providerName}}',
      text: "Bonjour {{firstName}},\n\n{{providerName}} a été lié à votre compte : vous pouvez maintenant vous connecter avec.\n\nSi ce n'était pas vous, contactez-nous tout de suite.\n",
      html: "<p>Bonjour {{firstName}},</p><p><strong>{{providerName}}</strong> a été lié à votre compte : vous pouvez maintenant vous connecter avec.</p><p>Si ce n'était pas vous, contactez-nous tout de suite.</p>",
    },
  },
  sign_in_method_unlinked: {
    en: {
      subject: 'You no longer sign in with {{providerName}}',
      text: 'Hello {{firstName}},\n\n{{providerName}} was unlinked from your account: it no longer signs you in, and the other sessions were signed out.\n\nIf it was not you, reset your password at once and contact us.\n',
      html: '<p>Hello {{firstName}},</p><p><strong>{{providerName}}</strong> was unlinked from your account: it no longer signs you in, and the other sessions were signed out.</p><p>If it was not you, reset your password at once and contact us.</p>',
    },
    fr: {
      subject: 'Vous ne vous connectez plus avec {{providerName}}',
      text: "Bonjour {{firstName}},\n\n{{providerName}} a été délié de votre compte : il ne permet plus de vous connecter, et les autres sessions ont été fermées.\n\nSi ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.\n",
      html: "<p>Bonjour {{firstName}},</p><p><strong>{{providerName}}</strong> a été délié de votre compte : il ne permet plus de vous connecter, et les autres sessions ont été fermées.</p><p>Si ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.</p>",
    },
  },
  email_change_code: {
    en: {
      subject: 'Confirm your new email address: {{code}}',
      text: 'Hello {{firstName}},\n\nTo use {{newEmail}} for your account, enter this code: {{code}}. It expires in {{expiresInMinutes}} minutes.\n\nIf you did not ask for it, you can ignore this email: nothing changes.\n',
      html: '<p>Hello {{firstName}},</p><p>To use <strong>{{newEmail}}</strong> for your account, enter this code: <strong style="font-size:20px;letter-spacing:4px">{{code}}</strong>.<br>It expires in {{expiresInMinutes}} minutes.</p><p>If you did not ask for it, you can ignore this email: nothing changes.</p>',
    },
    fr: {
      subject: 'Confirmez votre nouvelle adresse email : {{code}}',
      text: "Bonjour {{firstName}},\n\nPour utiliser {{newEmail}} pour votre compte, saisissez ce code : {{code}}. Il expire dans {{expiresInMinutes}} minutes.\n\nSi vous ne l'avez pas demandé, ignorez cet email : rien ne change.\n",
      html: '<p>Bonjour {{firstName}},</p><p>Pour utiliser <strong>{{newEmail}}</strong> pour votre compte, saisissez ce code : <strong style="font-size:20px;letter-spacing:4px">{{code}}</strong>.<br>Il expire dans {{expiresInMinutes}} minutes.</p><p>Si vous ne l\'avez pas demandé, ignorez cet email : rien ne change.</p>',
    },
  },
  email_changed: {
    en: {
      subject: 'Your email address was changed',
      text: 'Hello {{firstName}},\n\nThe email address of your account is now {{newEmail}}. This address no longer signs in, and the other sessions were signed out.\n\nIf it was not you, contact us at once.\n',
      html: '<p>Hello {{firstName}},</p><p>The email address of your account is now <strong>{{newEmail}}</strong>. This address no longer signs in, and the other sessions were signed out.</p><p>If it was not you, contact us at once.</p>',
    },
    fr: {
      subject: 'Votre adresse email a été changée',
      text: "Bonjour {{firstName}},\n\nL'adresse email de votre compte est maintenant {{newEmail}}. Cette adresse ne permet plus de se connecter, et les autres sessions ont été fermées.\n\nSi ce n'était pas vous, contactez-nous tout de suite.\n",
      html: "<p>Bonjour {{firstName}},</p><p>L'adresse email de votre compte est maintenant <strong>{{newEmail}}</strong>. Cette adresse ne permet plus de se connecter, et les autres sessions ont été fermées.</p><p>Si ce n'était pas vous, contactez-nous tout de suite.</p>",
    },
  },
  two_factor_enabled: {
    en: {
      subject: 'Two-factor authentication is on',
      text: 'Hello {{firstName}},\n\nTwo-factor authentication was just turned on for your account: signing in now takes your password and a code of your authenticator application. The other sessions were signed out.\n\nKeep your recovery codes in a safe place: each one replaces a code once if you lose your device.\n\nIf it was not you, reset your password at once and contact us.\n',
      html: '<p>Hello {{firstName}},</p><p>Two-factor authentication was just turned on for your account: signing in now takes your password and a code of your authenticator application. The other sessions were signed out.</p><p>Keep your recovery codes in a safe place: each one replaces a code once if you lose your device.</p><p>If it was not you, reset your password at once and contact us.</p>',
    },
    fr: {
      subject: 'La double authentification est activée',
      text: "Bonjour {{firstName}},\n\nLa double authentification vient d'être activée sur votre compte : la connexion demande maintenant votre mot de passe et un code de votre application d'authentification. Les autres sessions ont été fermées.\n\nGardez vos codes de récupération en lieu sûr : chacun remplace un code une fois si vous perdez votre appareil.\n\nSi ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.\n",
      html: "<p>Bonjour {{firstName}},</p><p>La double authentification vient d'être activée sur votre compte : la connexion demande maintenant votre mot de passe et un code de votre application d'authentification. Les autres sessions ont été fermées.</p><p>Gardez vos codes de récupération en lieu sûr : chacun remplace un code une fois si vous perdez votre appareil.</p><p>Si ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.</p>",
    },
  },
  two_factor_disabled: {
    en: {
      subject: 'Two-factor authentication is off',
      text: 'Hello {{firstName}},\n\nTwo-factor authentication was just turned off for your account: signing in no longer asks for a code of your authenticator application, and your recovery codes no longer work.\n\nIf it was not you, reset your password at once and contact us.\n',
      html: '<p>Hello {{firstName}},</p><p>Two-factor authentication was just turned off for your account: signing in no longer asks for a code of your authenticator application, and your recovery codes no longer work.</p><p>If it was not you, reset your password at once and contact us.</p>',
    },
    fr: {
      subject: 'La double authentification est désactivée',
      text: "Bonjour {{firstName}},\n\nLa double authentification vient d'être désactivée sur votre compte : la connexion ne demande plus de code de votre application d'authentification, et vos codes de récupération ne fonctionnent plus.\n\nSi ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.\n",
      html: "<p>Bonjour {{firstName}},</p><p>La double authentification vient d'être désactivée sur votre compte : la connexion ne demande plus de code de votre application d'authentification, et vos codes de récupération ne fonctionnent plus.</p><p>Si ce n'était pas vous, réinitialisez votre mot de passe tout de suite et contactez-nous.</p>",
    },
  },
  organization_invitation: {
    en: {
      subject: '{{inviterName}} invites you to join {{organizationName}}',
      text: 'Hello,\n\n{{inviterName}} invites you to join {{organizationName}} as {{roleName}}.\n\nOpen this link to accept (valid {{expiresInDays}} days):\n{{invitationUrl}}\n\nIf you do not know {{inviterName}}, ignore this email.\n',
      html: '<p>Hello,</p><p>{{inviterName}} invites you to join <strong>{{organizationName}}</strong> as {{roleName}}.</p><p><a href="{{invitationUrl}}">Accept the invitation</a> (valid {{expiresInDays}} days)</p><p>If you do not know {{inviterName}}, ignore this email.</p>',
    },
    fr: {
      subject: '{{inviterName}} vous invite à rejoindre {{organizationName}}',
      text: 'Bonjour,\n\n{{inviterName}} vous invite à rejoindre {{organizationName}} en tant que {{roleName}}.\n\nOuvrez ce lien pour accepter (valable {{expiresInDays}} jours) :\n{{invitationUrl}}\n\nSi vous ne connaissez pas {{inviterName}}, ignorez cet email.\n',
      html: '<p>Bonjour,</p><p>{{inviterName}} vous invite à rejoindre <strong>{{organizationName}}</strong> en tant que {{roleName}}.</p><p><a href="{{invitationUrl}}">Accepter l\'invitation</a> (valable {{expiresInDays}} jours)</p><p>Si vous ne connaissez pas {{inviterName}}, ignorez cet email.</p>',
    },
  },
  access_request_received: {
    en: {
      subject: '{{requesterName}} asks to join {{organizationName}}',
      text: 'Hello,\n\n{{requesterName}} ({{requesterEmail}}) asks to join {{organizationName}}.\n\n{{message}}\n\nReview the request:\n{{reviewUrl}}\n',
      html: '<p>Hello,</p><p>{{requesterName}} ({{requesterEmail}}) asks to join <strong>{{organizationName}}</strong>.</p><blockquote>{{message}}</blockquote><p><a href="{{reviewUrl}}">Review the request</a></p>',
    },
    fr: {
      subject: '{{requesterName}} demande à rejoindre {{organizationName}}',
      text: 'Bonjour,\n\n{{requesterName}} ({{requesterEmail}}) demande à rejoindre {{organizationName}}.\n\n{{message}}\n\nExaminer la demande :\n{{reviewUrl}}\n',
      html: '<p>Bonjour,</p><p>{{requesterName}} ({{requesterEmail}}) demande à rejoindre <strong>{{organizationName}}</strong>.</p><blockquote>{{message}}</blockquote><p><a href="{{reviewUrl}}">Examiner la demande</a></p>',
    },
  },
  access_request_accepted: {
    en: {
      subject: 'You have joined {{organizationName}}',
      text: 'Hello,\n\nYour request to join {{organizationName}} was accepted.\n',
      html: '<p>Hello,</p><p>Your request to join <strong>{{organizationName}}</strong> was accepted.</p>',
    },
    fr: {
      subject: 'Vous avez rejoint {{organizationName}}',
      text: 'Bonjour,\n\nVotre demande pour rejoindre {{organizationName}} a été acceptée.\n',
      html: '<p>Bonjour,</p><p>Votre demande pour rejoindre <strong>{{organizationName}}</strong> a été acceptée.</p>',
    },
  },
  access_request_refused: {
    en: {
      subject: 'Your request to join {{organizationName}}',
      text: 'Hello,\n\nYour request to join {{organizationName}} was not accepted.\n',
      html: '<p>Hello,</p><p>Your request to join <strong>{{organizationName}}</strong> was not accepted.</p>',
    },
    fr: {
      subject: 'Votre demande pour rejoindre {{organizationName}}',
      text: "Bonjour,\n\nVotre demande pour rejoindre {{organizationName}} n'a pas été acceptée.\n",
      html: "<p>Bonjour,</p><p>Votre demande pour rejoindre <strong>{{organizationName}}</strong> n'a pas été acceptée.</p>",
    },
  },
  project_invitation: {
    en: {
      subject: '{{inviterName}} shares {{projectName}} with you',
      text: 'Hello,\n\n{{inviterName}} invites you to the project {{projectName}} ({{organizationName}}) as {{roleName}}.\n\nOpen this link to accept (valid {{expiresInDays}} days):\n{{invitationUrl}}\n\nIf you do not know {{inviterName}}, ignore this email.\n',
      html: '<p>Hello,</p><p>{{inviterName}} invites you to the project <strong>{{projectName}}</strong> ({{organizationName}}) as {{roleName}}.</p><p><a href="{{invitationUrl}}">Accept the invitation</a> (valid {{expiresInDays}} days)</p><p>If you do not know {{inviterName}}, ignore this email.</p>',
    },
    fr: {
      subject: '{{inviterName}} partage {{projectName}} avec vous',
      text: 'Bonjour,\n\n{{inviterName}} vous invite sur le projet {{projectName}} ({{organizationName}}) en tant que {{roleName}}.\n\nOuvrez ce lien pour accepter (valable {{expiresInDays}} jours) :\n{{invitationUrl}}\n\nSi vous ne connaissez pas {{inviterName}}, ignorez cet email.\n',
      html: '<p>Bonjour,</p><p>{{inviterName}} vous invite sur le projet <strong>{{projectName}}</strong> ({{organizationName}}) en tant que {{roleName}}.</p><p><a href="{{invitationUrl}}">Accepter l\'invitation</a> (valable {{expiresInDays}} jours)</p><p>Si vous ne connaissez pas {{inviterName}}, ignorez cet email.</p>',
    },
  },
  project_access_request_received: {
    en: {
      subject: '{{requesterName}} asks to see {{projectName}}',
      text: 'Hello,\n\n{{requesterName}} ({{requesterEmail}}) asks to see the project {{projectName}}.\n\n{{message}}\n\nReview the request:\n{{reviewUrl}}\n',
      html: '<p>Hello,</p><p>{{requesterName}} ({{requesterEmail}}) asks to see the project <strong>{{projectName}}</strong>.</p><blockquote>{{message}}</blockquote><p><a href="{{reviewUrl}}">Review the request</a></p>',
    },
    fr: {
      subject: '{{requesterName}} demande à voir {{projectName}}',
      text: 'Bonjour,\n\n{{requesterName}} ({{requesterEmail}}) demande à voir le projet {{projectName}}.\n\n{{message}}\n\nExaminer la demande :\n{{reviewUrl}}\n',
      html: '<p>Bonjour,</p><p>{{requesterName}} ({{requesterEmail}}) demande à voir le projet <strong>{{projectName}}</strong>.</p><blockquote>{{message}}</blockquote><p><a href="{{reviewUrl}}">Examiner la demande</a></p>',
    },
  },
  project_access_request_accepted: {
    en: {
      subject: 'You can now see {{projectName}}',
      text: 'Hello,\n\nYour request to see the project {{projectName}} was accepted.\n',
      html: '<p>Hello,</p><p>Your request to see the project <strong>{{projectName}}</strong> was accepted.</p>',
    },
    fr: {
      subject: 'Vous avez maintenant accès à {{projectName}}',
      text: 'Bonjour,\n\nVotre demande pour voir le projet {{projectName}} a été acceptée.\n',
      html: '<p>Bonjour,</p><p>Votre demande pour voir le projet <strong>{{projectName}}</strong> a été acceptée.</p>',
    },
  },
  project_access_request_refused: {
    en: {
      subject: 'Your request to see {{projectName}}',
      text: 'Hello,\n\nYour request to see the project {{projectName}} was not accepted.\n',
      html: '<p>Hello,</p><p>Your request to see the project <strong>{{projectName}}</strong> was not accepted.</p>',
    },
    fr: {
      subject: 'Votre demande pour voir {{projectName}}',
      text: "Bonjour,\n\nVotre demande pour voir le projet {{projectName}} n'a pas été acceptée.\n",
      html: "<p>Bonjour,</p><p>Votre demande pour voir le projet <strong>{{projectName}}</strong> n'a pas été acceptée.</p>",
    },
  },
  early_access_invitation: {
    en: {
      subject: 'Your early access is open',
      text: 'Hello,\n\nYou asked for early access: it is open. Create your account with this email address:\n{{signUpUrl}}\n',
      html: '<p>Hello,</p><p>You asked for early access: it is open. Create your account with this email address.</p><p><a href="{{signUpUrl}}">Create my account</a></p>',
    },
    fr: {
      subject: 'Votre accès anticipé est ouvert',
      text: 'Bonjour,\n\nVous avez demandé un accès anticipé : il est ouvert. Créez votre compte avec cette adresse email :\n{{signUpUrl}}\n',
      html: '<p>Bonjour,</p><p>Vous avez demandé un accès anticipé : il est ouvert. Créez votre compte avec cette adresse email.</p><p><a href="{{signUpUrl}}">Créer mon compte</a></p>',
    },
  },
  operator_subscription_started: {
    en: {
      subject: 'New subscription: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} subscribed to {{productName}}.\n\nAmount: {{amount}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> subscribed to <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Nouvel abonnement : {{organizationName}}, {{productName}}',
      text: "{{organizationName}} s'est abonné à {{productName}}.\n\nMontant : {{amount}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n",
      html: "<p><strong>{{organizationName}}</strong> s'est abonné à <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>",
    },
  },
  operator_subscription_renewed: {
    en: {
      subject: 'Subscription renewed: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} renewed {{productName}}.\n\nAmount: {{amount}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> renewed <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Abonnement renouvelé : {{organizationName}}, {{productName}}',
      text: '{{organizationName}} a renouvelé {{productName}}.\n\nMontant : {{amount}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> a renouvelé <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>',
    },
  },
  operator_subscription_canceled: {
    en: {
      subject: 'Subscription canceled: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} canceled {{productName}}.\n\nAmount: {{amount}}\nReason: {{cancellationReason}}\nComment: {{cancellationComment}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> canceled <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Reason:</strong> {{cancellationReason}}<br><strong>Comment:</strong> {{cancellationComment}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Abonnement résilié : {{organizationName}}, {{productName}}',
      text: '{{organizationName}} a résilié {{productName}}.\n\nMontant : {{amount}}\nRaison : {{cancellationReason}}\nCommentaire : {{cancellationComment}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> a résilié <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Raison :</strong> {{cancellationReason}}<br><strong>Commentaire :</strong> {{cancellationComment}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>',
    },
  },
  operator_subscription_past_due: {
    en: {
      subject: 'Payment failed: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} failed to pay for {{productName}}.\n\nAmount: {{amount}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> failed to pay for <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Paiement échoué : {{organizationName}}, {{productName}}',
      text: "{{organizationName}} n'a pas pu payer {{productName}}.\n\nMontant : {{amount}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n",
      html: "<p><strong>{{organizationName}}</strong> n'a pas pu payer <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>",
    },
  },
  operator_purchase_completed: {
    en: {
      subject: 'New purchase: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} bought {{productName}}.\n\nAmount: {{amount}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> bought <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Nouvel achat : {{organizationName}}, {{productName}}',
      text: '{{organizationName}} a acheté {{productName}}.\n\nMontant : {{amount}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> a acheté <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>',
    },
  },
  operator_purchase_refunded: {
    en: {
      subject: 'Purchase refunded: {{organizationName}}, {{productName}}',
      text: '{{organizationName}} was refunded for {{productName}}.\n\nAmount: {{amount}}\nEvent: {{eventType}}\nAt: {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> was refunded for <strong>{{productName}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br><strong>Event:</strong> {{eventType}}<br><strong>At:</strong> {{occurredAt}}</p>',
    },
    fr: {
      subject: 'Achat remboursé : {{organizationName}}, {{productName}}',
      text: '{{organizationName}} a été remboursé pour {{productName}}.\n\nMontant : {{amount}}\nÉvénement : {{eventType}}\nDate : {{occurredAt}}\n',
      html: '<p><strong>{{organizationName}}</strong> a été remboursé pour <strong>{{productName}}</strong>.</p><p><strong>Montant :</strong> {{amount}}<br><strong>Événement :</strong> {{eventType}}<br><strong>Date :</strong> {{occurredAt}}</p>',
    },
  },
};
