// The first run's setup token, read from the address's fragment (pages/setup.vue), in memory only.
export function useSetupToken() {
  return useState<string>('setup-token', () => '');
}
