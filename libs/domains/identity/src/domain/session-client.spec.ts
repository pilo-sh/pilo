import { describe, expect, it } from 'vitest';
import { approximateAddress, sessionDevice } from './session-client.js';

describe('what a session shows of its visitor (ADR-028 § 4)', () => {
  it('names the browser and the system, never a version', () => {
    expect(
      sessionDevice(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      ),
    ).toEqual({ browser: 'Safari', os: 'macOS' });
    expect(
      sessionDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0',
      ),
    ).toEqual({ browser: 'Edge', os: 'Windows' });
    expect(
      sessionDevice(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
      ),
    ).toEqual({ browser: 'Chrome', os: 'Android' });
    expect(
      sessionDevice(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
      ),
    ).toEqual({ browser: 'Firefox', os: 'iOS' });
    expect(sessionDevice('curl/8.7.1')).toEqual({ browser: null, os: null });
    expect(sessionDevice(null)).toEqual({ browser: null, os: null });
  });

  it('shows the network of an address, never the address', () => {
    expect(approximateAddress('203.0.113.7')).toBe('203.0.113.0/24');
    expect(approximateAddress('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3::/48');
    expect(approximateAddress('2001:db8::1')).toBe('2001:db8:0::/48');
    expect(approximateAddress('::ffff:198.51.100.23')).toBe('198.51.100.0/24');
    expect(approximateAddress('not an address')).toBeNull();
    expect(approximateAddress(null)).toBeNull();
  });
});
