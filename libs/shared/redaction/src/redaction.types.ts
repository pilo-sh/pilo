// What may be said of an error in a log or a stored diagnostic (#70): no SQL, parameters, detail,
// request, credential or arbitrary message.
export interface SafeError {
  name: string;
  message: string;
  code?: string;
  constraint?: string;
  table?: string;
  schema?: string;
  column?: string;
  routine?: string;
  // Stack frames only: the first line of a stack repeats the message.
  stack?: string;
  cause?: SafeError;
}

// Classes whose messages are fixed by the code, so safe to show (e.g. a domain's errors).
export type TrustedErrorClass = abstract new (...args: never[]) => Error;

export interface SafeErrorOptions {
  trusted?: readonly TrustedErrorClass[];
  // Keep the stack frames (logs); stored diagnostics leave them out.
  withStack?: boolean;
}
