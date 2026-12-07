import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { DEFAULT_APPLICATION_ID, scopedApplicationId } from '@pilo/database';
import { defer, firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ApplicationScopeInterceptor } from './application-scope.interceptor.js';

describe('ApplicationScopeInterceptor', () => {
  it('runs the handler, and what it awaits, for the default application', async () => {
    const handler: CallHandler = {
      handle: () =>
        defer(async () => {
          await new Promise((resolve) => setTimeout(resolve, 1));
          return scopedApplicationId();
        }),
    };
    const result = await firstValueFrom(
      new ApplicationScopeInterceptor().intercept({} as ExecutionContext, handler),
    );
    expect(result).toBe(DEFAULT_APPLICATION_ID);
    expect(scopedApplicationId()).toBeUndefined();
  });
});
