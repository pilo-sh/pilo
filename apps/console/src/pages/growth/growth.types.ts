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
  // Where an invitation sends the person to create their account (#310); null: no invitation.
  signUpUrl: string | null;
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
  removeTitle: (code: string) => string;
  removeDescription: (code: string, last: boolean) => string;
}

// Typed addresses flushed into the list: what was kept as typed (refused) and the new list.
export interface EmailsFlush {
  emails: string[];
  kept: string[];
}

// A message sent through the contact form (GET /v1/admin/contact/messages, #298), newest first.
export interface ContactMessage {
  id: string;
  // Optional on the form: null when the visitor left it empty.
  name: string | null;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface ContactMessagePage {
  items: ContactMessage[];
  pageInfo: { nextCursor: string | null };
}

// A request on the early-access waitlist (GET /v1/admin/early-access/requests, #299), newest
// first: who asked, how they described themselves, their referral code and how many joined with
// it, and what they said they would build and what stops them.
export interface EarlyAccessRequest {
  id: string;
  email: string;
  status: EarlyAccessStatus;
  profile: string | null;
  locale: string;
  referralCode: string;
  referredByCode: string | null;
  referrals: number;
  idea: string | null;
  blocker: string | null;
  invitedAt: string | null;
  // When an admin declined it (#522); inviting it later clears it.
  declinedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// pending until an admin invites the address.
export type EarlyAccessStatus = 'pending' | 'invited' | 'declined';

export interface EarlyAccessFilter {
  status: EarlyAccessStatus | '';
  profile: string;
}

export interface EarlyAccessRequestPage {
  items: EarlyAccessRequest[];
  pageInfo: { nextCursor: string | null };
}

// PUT /v1/admin/early-access/settings: the referral link always; the sign-up page left out is kept.
export interface EarlyAccessSettingsInput {
  referralUrlTemplate: string | null;
  signUpUrl?: string | null;
}
