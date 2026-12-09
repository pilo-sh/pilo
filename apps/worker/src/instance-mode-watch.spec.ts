import { InstanceModeMismatchError } from '@pilo/database';
import type { InstanceMode } from '@pilo/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchInstanceMode } from './instance-mode-watch.js';

function watch(configured: InstanceMode, read: () => Promise<InstanceMode | undefined>) {
  const onMismatch = vi.fn();
  const onUnreadable = vi.fn();
  const stop = watchInstanceMode({
    read,
    configured,
    intervalMs: 1000,
    onMismatch,
    onUnreadable,
  });
  return { onMismatch, onUnreadable, stop };
}

describe('watchInstanceMode (#401)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets the worker run while the recorded mode is its own', async () => {
    const read = vi.fn(async () => 'self-hosted' as const);
    const { onMismatch, onUnreadable, stop } = watch('self-hosted', read);
    await vi.advanceTimersByTimeAsync(3000);
    expect(read).toHaveBeenCalledTimes(3);
    expect(onMismatch).not.toHaveBeenCalled();
    expect(onUnreadable).not.toHaveBeenCalled();
    stop();
  });

  it('stops a self-hosted worker once the instance is recorded as operated, and only once', async () => {
    let recorded: InstanceMode = 'self-hosted';
    const read = vi.fn(async () => recorded);
    const { onMismatch } = watch('self-hosted', read);
    await vi.advanceTimersByTimeAsync(1000);
    expect(onMismatch).not.toHaveBeenCalled();

    recorded = 'operated';
    await vi.advanceTimersByTimeAsync(1000);
    expect(onMismatch).toHaveBeenCalledTimes(1);
    expect(onMismatch.mock.calls[0]?.[0]).toBeInstanceOf(InstanceModeMismatchError);
    expect(onMismatch.mock.calls[0]?.[0].message).toMatch(/set INSTANCE_MODE=operated/);

    await vi.advanceTimersByTimeAsync(5000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(onMismatch).toHaveBeenCalledTimes(1);
  });

  it('stops an operated worker once the instance is no longer operated, or its record is gone', async () => {
    const stopped = watch('operated', async () => 'self-hosted');
    await vi.advanceTimersByTimeAsync(1000);
    expect(stopped.onMismatch).toHaveBeenCalledTimes(1);

    const erased = watch('operated', async () => undefined);
    await vi.advanceTimersByTimeAsync(1000);
    expect(erased.onMismatch).toHaveBeenCalledTimes(1);
  });

  it('keeps the worker in its mode when the database cannot be read, and decides at the next reading', async () => {
    const read = vi
      .fn<() => Promise<InstanceMode | undefined>>()
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockResolvedValueOnce('operated')
      .mockResolvedValue('self-hosted');
    const { onMismatch, onUnreadable } = watch('operated', read);
    await vi.advanceTimersByTimeAsync(2000);
    expect(onUnreadable).toHaveBeenCalledTimes(1);
    expect(onMismatch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onMismatch).toHaveBeenCalledTimes(1);
  });

  it('reads nothing once stopped', async () => {
    const read = vi.fn(async () => 'operated' as const);
    const { stop } = watch('operated', read);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(read).not.toHaveBeenCalled();
  });
});
