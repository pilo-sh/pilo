import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { DEFAULT_APPLICATION_ID, scopedApplicationId } from '@pilo/database';
import { APPLICATION_ID_LOCAL } from '@pilo/http';
import { defer, firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ApplicationScopeInterceptor } from './application-scope.interceptor.js';

// A request whose credential named `named`, if any.
function contextFor(named?: string): ExecutionContext {
  const locals = named === undefined ? {} : { [APPLICATION_ID_LOCAL]: named };
  return { switchToHttp: () => ({ getResponse: () => ({ locals }) }) } as ExecutionContext;
}

const handler: CallHandler = {
  handle: () =>
    defer(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return scopedApplicationId();
    }),
};

describe('ApplicationScopeInterceptor', () => {
  it('runs the handler, and what it awaits, for the default application', async () => {
    const result = await firstValueFrom(
      new ApplicationScopeInterceptor().intercept(contextFor(), handler),
    );
    expect(result).toBe(DEFAULT_APPLICATION_ID);
    expect(scopedApplicationId()).toBeUndefined();
  });

  it('runs it for the application its credential named', async () => {
    const result = await firstValueFrom(
      new ApplicationScopeInterceptor().intercept(
        contextFor('app_70000000000000000000000000'),
        handler,
      ),
    );
    expect(result).toBe('app_70000000000000000000000000');
  });
});
