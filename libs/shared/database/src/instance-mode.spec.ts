import { describe, expect, it } from 'vitest';
import { InstanceModeMismatchError } from './database.errors.js';
import { assertInstanceMode } from './instance-mode.js';

// The worker's decision (#401): recorded by the API, configured on the worker.
describe('assertInstanceMode', () => {
  it('accepts the mode the API recorded', () => {
    expect(() => assertInstanceMode('self-hosted', 'self-hosted')).not.toThrow();
    expect(() => assertInstanceMode('operated', 'operated')).not.toThrow();
  });

  it('refuses a worker left self-hosted on an operated instance, naming the variable to set', () => {
    expect(() => assertInstanceMode('operated', 'self-hosted')).toThrow(InstanceModeMismatchError);
    expect(() => assertInstanceMode('operated', 'self-hosted')).toThrow(
      /set INSTANCE_MODE=operated on the worker/,
    );
  });

  it('refuses a worker configured as operated on an instance its API runs self-hosted', () => {
    expect(() => assertInstanceMode('self-hosted', 'operated')).toThrow(InstanceModeMismatchError);
    expect(() => assertInstanceMode('self-hosted', 'operated')).toThrow(
      /INSTANCE_MODE=operated or OPERATOR_API_KEY.*set OPERATOR_API_KEY on the API/,
    );
  });

  it('refuses either mode while nothing is recorded', () => {
    for (const configured of ['self-hosted', 'operated'] as const) {
      expect(() => assertInstanceMode(undefined, configured)).toThrow(InstanceModeMismatchError);
      expect(() => assertInstanceMode(undefined, configured)).toThrow(
        /not recorded yet: the API records it when it starts/,
      );
    }
  });
});
