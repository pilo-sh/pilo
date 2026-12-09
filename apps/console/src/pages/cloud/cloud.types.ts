// What the verification page needs from the sign-up before it: carried in the history entry, never
// in the address. No password is ever part of it.
export interface VerifyState {
  email: string;
  // Seconds before a new code may be asked.
  retryAfter: number;
}

// A wait counted down, as it is worded: « 58 s » under a minute, « 15 min » above.
export interface Wait {
  unit: 'seconds' | 'minutes';
  count: number;
}
