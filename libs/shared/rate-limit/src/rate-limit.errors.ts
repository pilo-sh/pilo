export class RateLimitExceededError extends Error {
  constructor(
    readonly rule: string,
    readonly retryAfterSeconds: number,
  ) {
    super(`Rate limit "${rule}" exceeded`);
    this.name = 'RateLimitExceededError';
  }
}
