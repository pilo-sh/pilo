import { useMutation, useQuery } from '@tanstack/react-query';
import { get, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  ORGANIZATION_SETTINGS_API,
  ORGANIZATION_SETTINGS_KEY,
  PROJECT_SETTINGS_API,
  PROJECT_SETTINGS_KEY,
} from './organizations.constants';
import type {
  OrganizationSettings,
  OrganizationSettingsInput,
  ProjectSettings,
  ProjectSettingsInput,
} from './organizations.types';

// The organization and project settings (libs/domains/organizations and projects): read by every
// role, changed by owners and admins. Each PUT answers the whole settings, kept as the new read.

export function useOrganizationSettings() {
  return useQuery({
    queryKey: ORGANIZATION_SETTINGS_KEY,
    queryFn: () => get<OrganizationSettings>(ORGANIZATION_SETTINGS_API),
  });
}

export function useProjectSettings() {
  return useQuery({
    queryKey: PROJECT_SETTINGS_KEY,
    queryFn: () => get<ProjectSettings>(PROJECT_SETTINGS_API),
  });
}

export function useSaveOrganizationSettings() {
  return useMutation({
    mutationFn: (input: OrganizationSettingsInput) =>
      put<OrganizationSettings>(ORGANIZATION_SETTINGS_API, input),
    onSuccess: (settings) => queryClient.setQueryData(ORGANIZATION_SETTINGS_KEY, settings),
  });
}

export function useSaveProjectSettings() {
  return useMutation({
    mutationFn: (input: ProjectSettingsInput) => put<ProjectSettings>(PROJECT_SETTINGS_API, input),
    onSuccess: (settings) => queryClient.setQueryData(PROJECT_SETTINGS_KEY, settings),
  });
}
