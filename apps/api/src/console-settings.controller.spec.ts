import type { ApiConfig } from '@pilo/config';
import { describe, expect, it } from 'vitest';
import { ConsoleSettingsController } from './console-settings.controller.js';

const settings = (consoleSignInUrl?: string) =>
  new ConsoleSettingsController({ consoleSignInUrl } as ApiConfig).settings();

describe('ConsoleSettingsController', () => {
  it("names the cloud operator's sign-in when configured, and none otherwise (#327)", () => {
    expect(settings('https://pilo.sh/sign-in')).toEqual({ signInUrl: 'https://pilo.sh/sign-in' });
    expect(settings()).toEqual({ signInUrl: null });
  });
});
