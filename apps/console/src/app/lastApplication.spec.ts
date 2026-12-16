import { afterEach, describe, expect, it, vi } from 'vitest';
import { lastApplication, rememberApplication } from './lastApplication';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('the application last opened (#460)', () => {
  it('is kept per person', () => {
    rememberApplication('adm_ada', 'app_2');
    expect(lastApplication('adm_ada')).toBe('app_2');
    expect(lastApplication('adm_bob')).toBeUndefined();
  });

  it('is none when the browser refuses storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('refused');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });
    expect(() => rememberApplication('adm_ada', 'app_2')).not.toThrow();
    expect(lastApplication('adm_ada')).toBeUndefined();
  });
});
