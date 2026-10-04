// A code of the instance's topic whitelist.
export type ContactTopicCode = string;

export interface ContactMessageState {
  id: string;
  // Optional on the contact form.
  name: string | null;
  email: string;
  topic: ContactTopicCode;
  message: string;
  createdAt: Date;
}

export interface SendContactMessage {
  id: string;
  name?: string | null;
  email: string;
  topic: ContactTopicCode;
  message: string;
  now: Date;
}

export interface ContactTopicState {
  code: ContactTopicCode;
  createdAt: Date;
}

export interface ContactSettingsState {
  notificationRecipients: string[];
  updatedAt: Date | null;
}
