import { describe, expect, it, vi } from 'vitest';
import { announceFirstRun } from './first-run.js';

const issued = { token: 'logged-token', configuredAccepted: false };

function start(instanceMode: 'self-hosted' | 'operated', consoleHost?: string) {
  const issue = { execute: vi.fn(async () => issued) };
  const logger = { warn: vi.fn() };
  const announced = announceFirstRun(
    issue,
    { instanceMode, consoleHost, setupToken: undefined },
    logger,
  );
  return { issue, logger, announced };
}

describe('announceFirstRun', () => {
  it('writes the first-run link of a self-hosted instance without an admin', async () => {
    const { issue, logger, announced } = start('self-hosted', 'console.example.test');
    await announced;
    expect(issue.execute).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('https://console.example.test/setup#logged-token'),
    );
  });

  it('issues no setup token on an operated instance, which has no first run (ADR-022 § 8)', async () => {
    const { issue, logger, announced } = start('operated');
    await announced;
    expect(issue.execute).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
