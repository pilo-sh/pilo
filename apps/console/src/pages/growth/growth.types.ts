// The growth section's shapes, as apps/api/openapi.json describes /v1/admin/early-access/* and
// /v1/admin/contact/*.

// A list as the admin API answers it.
export interface ItemList<T> {
  items: T[];
}

// A code of a public form's whitelist: an early access profile or a contact topic.
export interface GrowthCode {
  code: string;
  createdAt: string;
}

// The early access form's settings: the link each person on the waitlist shares, holding {code}.
export interface EarlyAccessSettings {
  referralUrlTemplate: string | null;
  updatedAt: string | null;
}

// The contact form's settings: the addresses told of each new message.
export interface ContactSettings {
  notificationRecipients: string[];
  updatedAt: string | null;
}

// A whitelist's words and calls, for the shared list of codes.
export interface CodeListText {
  title: string;
  description: string;
  empty: string;
  hint: string;
  placeholder: string;
  add: string;
  newTitle: string;
  removeTitle: (code: string) => string;
  removeDescription: (code: string, last: boolean) => string;
}

// Typed addresses flushed into the list: what was kept as typed (refused) and the new list.
export interface EmailsFlush {
  emails: string[];
  kept: string[];
}
