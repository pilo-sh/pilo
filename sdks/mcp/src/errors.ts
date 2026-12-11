/**
 * A refusal of the admin API, or no answer at all. Carries what the assistant needs to explain it
 * (the route, Pilo's code, its request id) and never the credential, a header or a body sent.
 */
export class PiloAdminError extends Error {
  override readonly name = 'PiloAdminError';

  constructor(
    /** `METHOD /path` of the contract, with its placeholders: never the values sent. */
    readonly route: string,
    /** The HTTP status, `0` when nothing answered. */
    readonly status: number,
    /** Pilo's error code (`INSUFFICIENT_SCOPE`…), `UNKNOWN_ERROR` or `CONNECTION_FAILED`. */
    readonly code: string,
    message: string,
    /** Pilo's request id, to quote when asking about the failure. */
    readonly requestId: string | undefined,
  ) {
    super(message);
  }
}

/** Refused before any request: the operation is not one the tools may call. */
export class OperationNotAllowedError extends Error {
  override readonly name = 'OperationNotAllowedError';

  constructor(readonly route: string) {
    super(`${route} is not an operation of the Pilo MCP server`);
  }
}

/** Inputs a tool's schema cannot refuse alone (one of two fields, depending on a third). */
export class ToolInputError extends Error {
  override readonly name = 'ToolInputError';
}
