import type { z } from 'zod';

export class InvalidConfigError extends Error {
  constructor(issues: z.core.$ZodIssue[]) {
    // Only variable names and rule violations: values may be secrets.
    const details = issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    super(`Invalid environment configuration: ${details}`);
    this.name = 'InvalidConfigError';
  }
}
