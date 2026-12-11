import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, parseApiUrl } from './config.js';
import { startupMessage } from './messages.js';

const CREDENTIAL = 'pilo-admin-credential-do-not-leak-0123456789';

describe('configuration', () => {
  it.each([
    'https://api.example.test',
    'https://api.example.test/pilo',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://[::1]:3000',
  ])('accepts %s', (value) => {
    expect(parseApiUrl(value).href).toContain(new URL(value).host);
  });

  it.each([
    ['plain HTTP to a network host', 'http://api.example.test'],
    ['plain HTTP to a private address', 'http://10.0.0.5:3000'],
    ['another scheme', 'ftp://api.example.test'],
    ['credentials in the URL', 'https://user:pass@api.example.test'],
    ['a query', 'https://api.example.test/?token=x'],
    ['a fragment', 'https://api.example.test/#x'],
    ['no URL', 'not a url'],
    ['nothing', ''],
  ])('refuses %s', (_, value) => {
    expect(() => parseApiUrl(value)).toThrow(ConfigError);
  });

  it('never quotes the values it refuses', () => {
    try {
      parseApiUrl('http://api.example.test/secret-path');
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain('secret-path');
    }
  });

  it('requires the credential, and keeps writes off unless explicitly on', () => {
    expect(() => loadConfig({ PILO_API_URL: 'https://api.example.test' })).toThrow(
      'PILO_ADMIN_TOKEN is not set',
    );
    const base = { PILO_API_URL: 'https://api.example.test', PILO_ADMIN_TOKEN: CREDENTIAL };
    expect(loadConfig(base).allowWrites).toBe(false);
    expect(loadConfig({ ...base, PILO_MCP_ALLOW_WRITES: 'false' }).allowWrites).toBe(false);
    expect(loadConfig({ ...base, PILO_MCP_ALLOW_WRITES: 'on please' }).allowWrites).toBe(false);
    expect(loadConfig({ ...base, PILO_MCP_ALLOW_WRITES: 'true' }).allowWrites).toBe(true);
    expect(loadConfig({ ...base, PILO_MCP_ALLOW_WRITES: '1' }).allowWrites).toBe(true);
  });

  it('starts with a message that names the origin and the write mode, never the credential', () => {
    const config = loadConfig({
      PILO_API_URL: 'https://api.example.test/',
      PILO_ADMIN_TOKEN: CREDENTIAL,
    });
    const message = startupMessage(config);
    expect(message).toContain('https://api.example.test');
    expect(message).toContain('read-only');
    expect(message).not.toContain(CREDENTIAL);
  });
});
