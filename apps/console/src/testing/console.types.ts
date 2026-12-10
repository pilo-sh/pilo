import type { UserEvent } from '@testing-library/user-event';

// The console opened by a test.
export interface ConsoleView {
  user: UserEvent;
  // The addresses the console asked to be loaded again at, under its base.
  loaded: string[];
  // The other sites the console sent the browser to.
  left: string[];
  // The address under the console's base.
  path(): string;
  close(): void;
}
