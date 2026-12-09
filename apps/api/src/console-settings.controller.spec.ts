import type { ApiConfig } from '@pilo/config';
import { describe, expect, it } from 'vitest';
import { ConsoleSettingsController } from './console-settings.controller.js';

const settings = (consolePlatformUrl?: string) =>
  new ConsoleSettingsController({ consolePlatformUrl } as ApiConfig).settings();

describe('ConsoleSettingsController', () => {
  it("names the platform of the console's cloud mode when configured, and none otherwise (#379)", () => {
    expect(settings('https://platform.example.com/v1')).toEqual({
      platformUrl: 'https://platform.example.com/v1',
    });
    expect(settings()).toEqual({ platformUrl: null });
  });
});
