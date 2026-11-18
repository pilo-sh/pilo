import { BlockContextKey, type BlockHost } from '~/components/trame/context';

// The console's block host (plugins/block-host.ts), for the console's own components: the same
// links and permissions the Trame blocks get.
export function useBlockHost(): BlockHost {
  const host = inject(BlockContextKey, null);
  if (!host) {
    throw new Error('The block host is provided by plugins/block-host.ts.');
  }
  return host;
}
