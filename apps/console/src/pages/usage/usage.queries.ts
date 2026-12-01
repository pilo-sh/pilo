import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, patch, post, put } from '@/lib/api';
import { USAGE_API, USAGE_QUERY_KEYS } from './usage.constants';
import type {
  InstanceApiKey,
  ItemList,
  MeterEditInput,
  MeterInput,
  PricingRule,
  PricingVersion,
  SourceEditInput,
  SourceInput,
  UsageMeter,
  UsageSettings,
  UsageSettingsInput,
  UsageSource,
} from './usage.types';

// The usage reads and writes (libs/domains/usage, usage-admin.controller.ts): read by every
// role; owners and admins change them.

function meterPath(key: string): string {
  return `${USAGE_API.meters}/${encodeURIComponent(key)}`;
}

function sourcePath(key: string): string {
  return `${USAGE_API.sources}/${encodeURIComponent(key)}`;
}

function credentialPath(key: string, apiKeyId: string): string {
  return `${sourcePath(key)}/credentials/${encodeURIComponent(apiKeyId)}`;
}

// A record kept in a cached list: replaced when there, added otherwise.
function keep<T>(list: T[] | undefined, item: T, same: (one: T) => boolean): T[] {
  if (!list) return [item];
  return list.some(same) ? list.map((one) => (same(one) ? item : one)) : [...list, item];
}

export function useMeters() {
  return useQuery({
    queryKey: USAGE_QUERY_KEYS.meters,
    queryFn: async () => (await get<ItemList<UsageMeter>>(USAGE_API.meters)).items,
  });
}

export function useCreateMeter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: MeterInput) => post<UsageMeter>(USAGE_API.meters, input),
    onSuccess: (meter) => {
      client.setQueryData<UsageMeter[]>(USAGE_QUERY_KEYS.meters, (list) =>
        keep(list, meter, (one) => one.key === meter.key),
      );
      void client.invalidateQueries({ queryKey: USAGE_QUERY_KEYS.meters });
    },
  });
}

export function useUpdateMeter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ key, input }: { key: string; input: MeterEditInput }) =>
      patch<UsageMeter>(meterPath(key), input),
    onSuccess: (meter) => {
      client.setQueryData<UsageMeter[]>(USAGE_QUERY_KEYS.meters, (list) =>
        keep(list, meter, (one) => one.key === meter.key),
      );
      void client.invalidateQueries({ queryKey: USAGE_QUERY_KEYS.meters });
    },
  });
}

export function useSources() {
  return useQuery({
    queryKey: USAGE_QUERY_KEYS.sources,
    queryFn: async () => (await get<ItemList<UsageSource>>(USAGE_API.sources)).items,
  });
}

// The instance's API keys, to name the keys a source reports with and offer the ones it may link.
export function useApiKeys() {
  return useQuery({
    queryKey: USAGE_QUERY_KEYS.apiKeys,
    queryFn: async () => (await get<ItemList<InstanceApiKey>>(USAGE_API.apiKeys)).items,
  });
}

function useKeepSource() {
  const client = useQueryClient();
  return (source: UsageSource) => {
    client.setQueryData<UsageSource[]>(USAGE_QUERY_KEYS.sources, (list) =>
      keep(list, source, (one) => one.key === source.key),
    );
    void client.invalidateQueries({ queryKey: USAGE_QUERY_KEYS.sources });
  };
}

export function useCreateSource() {
  const keepSource = useKeepSource();
  return useMutation({
    mutationFn: (input: SourceInput) => post<UsageSource>(USAGE_API.sources, input),
    onSuccess: keepSource,
  });
}

export function useUpdateSource() {
  const keepSource = useKeepSource();
  return useMutation({
    mutationFn: ({ key, input }: { key: string; input: SourceEditInput }) =>
      patch<UsageSource>(sourcePath(key), input),
    onSuccess: keepSource,
  });
}

// Linking or withdrawing a key applies at once; a key reports for one source at most.
export function useLinkKey() {
  const keepSource = useKeepSource();
  return useMutation({
    mutationFn: ({ key, apiKeyId }: { key: string; apiKeyId: string }) =>
      put<UsageSource>(credentialPath(key, apiKeyId)),
    onSuccess: keepSource,
  });
}

export function useUnlinkKey() {
  const client = useQueryClient();
  const keepSource = useKeepSource();
  return useMutation({
    mutationFn: ({ key, apiKeyId }: { key: string; apiKeyId: string }) =>
      del<UsageSource | undefined>(credentialPath(key, apiKeyId)),
    // An answer without the source: the sources are read again.
    onSuccess: (source) =>
      source
        ? keepSource(source)
        : void client.invalidateQueries({ queryKey: USAGE_QUERY_KEYS.sources }),
  });
}

// The versions, the one in force first.
export function usePricingVersions() {
  return useQuery({
    queryKey: USAGE_QUERY_KEYS.pricingVersions,
    queryFn: async () =>
      (await get<ItemList<PricingVersion>>(USAGE_API.pricingVersions)).items.toSorted(
        (a, b) => b.number - a.number,
      ),
  });
}

export function usePublishPricing() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (rules: PricingRule[]) =>
      post<PricingVersion>(USAGE_API.pricingVersions, { rules }),
    onSuccess: (version) => {
      client.setQueryData<PricingVersion[]>(USAGE_QUERY_KEYS.pricingVersions, (list) => [
        version,
        ...(list ?? []).filter((one) => one.number !== version.number),
      ]);
      void client.invalidateQueries({ queryKey: USAGE_QUERY_KEYS.pricingVersions });
    },
  });
}

export function useUsageSettings() {
  return useQuery({
    queryKey: USAGE_QUERY_KEYS.settings,
    queryFn: () => get<UsageSettings>(USAGE_API.settings),
  });
}

export function useSaveUsageSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UsageSettingsInput) => put<UsageSettings>(USAGE_API.settings, input),
    onSuccess: (settings) => client.setQueryData(USAGE_QUERY_KEYS.settings, settings),
  });
}
