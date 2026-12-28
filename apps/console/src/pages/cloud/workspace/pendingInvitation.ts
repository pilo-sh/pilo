import { INVITATION_TOKEN_STORAGE_KEY } from './workspace.constants';

// An emailed invitation link's token, kept in this tab while its reader signs in or signs up, so
// that the sign-in brings them back to answer it. Never in an address: no request carries it.

export function keepInvitation(token: string): void {
  sessionStorage.setItem(INVITATION_TOKEN_STORAGE_KEY, token);
}

export function pendingInvitation(): string {
  return sessionStorage.getItem(INVITATION_TOKEN_STORAGE_KEY) ?? '';
}

export function forgetInvitation(): void {
  sessionStorage.removeItem(INVITATION_TOKEN_STORAGE_KEY);
}
