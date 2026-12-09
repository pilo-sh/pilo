import { describe, expect, it, vi } from 'vitest';
import { announceInstanceMode } from './instance-mode.js';

describe('announceInstanceMode (#401)', () => {
  it('says nothing at a first start, or while the mode stays the same', () => {
    const logger = { warn: vi.fn() };
    announceInstanceMode(undefined, { instanceMode: 'operated' }, logger);
    announceInstanceMode('operated', { instanceMode: 'operated' }, logger);
    announceInstanceMode('self-hosted', { instanceMode: 'self-hosted' }, logger);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns when the instance changes hands, naming the variable of the worker', () => {
    const logger = { warn: vi.fn() };
    announceInstanceMode('self-hosted', { instanceMode: 'operated' }, logger);
    announceInstanceMode('operated', { instanceMode: 'self-hosted' }, logger);
    expect(logger.warn.mock.calls.map(([line]) => line)).toEqual([
      expect.stringMatching(/was self-hosted and is now operated.*INSTANCE_MODE/),
      expect.stringMatching(/was operated and is now self-hosted.*INSTANCE_MODE/),
    ]);
  });
});
