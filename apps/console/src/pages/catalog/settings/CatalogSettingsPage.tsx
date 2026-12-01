import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@shadcnstack/react/components/tags-input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { SegmentedChoice } from '../CatalogParts';
import { CHANGE_TIMINGS, MAX_SUPPORTED_LOCALES, NO_PRIMARY_GROUP } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { useCatalogSettings, useGroups, useSaveCatalogSettings } from '../catalog.queries';
import { isLocale, languageProblems, normalizeLocale } from '../catalog.rules';
import type { CatalogGroup, CatalogSettings, ChangeTiming } from '../catalog.types';

// The rules of the whole catalog, each card saved on its own (only what changed is sent): the
// group whose active offer is each organization's primary offer, the languages offers are
// translated into and the default one, and when an upgrade or a downgrade takes effect. A
// read-only admin sees them without the saves.
export function CatalogSettingsPage() {
  const { t } = useI18n();
  const settings = useCatalogSettings();
  const groups = useGroups();
  return (
    <Page title={t('catalogSettings.title')} description={t('catalogSettings.lead')}>
      <QueryState query={settings}>
        {(stored) => (
          <div className="flex max-w-3xl flex-col gap-6">
            <PrimaryGroupCard settings={stored} groups={groups.data ?? []} />
            <LanguagesCard settings={stored} />
            <TimingsCard settings={stored} />
          </div>
        )}
      </QueryState>
    </Page>
  );
}

function PrimaryGroupCard({
  settings,
  groups,
}: {
  settings: CatalogSettings;
  groups: readonly CatalogGroup[];
}) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveCatalogSettings();
  const [group, setGroup] = useState(settings.primaryGroupKey ?? NO_PRIMARY_GROUP);
  const dirty = (group || null) !== settings.primaryGroupKey;
  return (
    <SettingsCard
      title={t('catalogSettings.primary.title')}
      description={t('catalogSettings.primary.lead')}
      {...(can && { onSubmit: () => save.mutate({ primaryGroupKey: group || null }) })}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      <NativeSelect
        className="w-full sm:w-80"
        value={group}
        disabled={!can}
        aria-label={t('catalogSettings.primary.title')}
        onChange={(event) => setGroup(event.target.value)}
      >
        <NativeSelectOption value={NO_PRIMARY_GROUP}>
          {t('catalogSettings.primary.none')}
        </NativeSelectOption>
        {groups.map((one) => (
          <NativeSelectOption key={one.key} value={one.key}>
            {`${one.name} (${one.key})`}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </SettingsCard>
  );
}

// The languages offers are translated into (empty: any) and the default one. Adding the first
// language keeps the default listed, so the default stays one of them.
function LanguagesCard({ settings }: { settings: CatalogSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const format = useCatalogFormat();
  const save = useSaveCatalogSettings();
  const [supported, setSupported] = useState<string[]>(() => [...settings.supportedLocales]);
  const [defaultLocale, setDefaultLocale] = useState(settings.defaultLocale);
  const [typed, setTyped] = useState('');
  const [typedRefused, setTypedRefused] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const problems = languageProblems(defaultLocale, supported);
  const defaultOutside = problems.includes('defaultOutside');
  const dirty =
    defaultLocale !== settings.defaultLocale ||
    supported.join() !== settings.supportedLocales.join();

  const addTyped = () => {
    const code = normalizeLocale(typed);
    if (!code) {
      setTypedRefused(false);
      return;
    }
    if (!isLocale(code)) {
      setTypedRefused(true);
      return;
    }
    const start = supported.length ? supported : [defaultLocale];
    setSupported([...new Set([...start, code])].slice(0, MAX_SUPPORTED_LOCALES));
    setTyped('');
    setTypedRefused(false);
  };

  const submit = () => {
    setRefused(problems);
    if (problems.length) return;
    save.mutate({
      ...(defaultLocale !== settings.defaultLocale && { defaultLocale }),
      ...(supported.join() !== settings.supportedLocales.join() && {
        supportedLocales: supported,
      }),
    });
  };

  return (
    <SettingsCard
      title={t('catalogSettings.languages.title')}
      description={t('catalogSettings.languages.lead')}
      {...(can && { onSubmit: submit })}
      dirty={dirty && !defaultOutside}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      <FormRow
        id="catalog-languages"
        label={t('catalogSettings.languages.supported')}
        description={
          typedRefused
            ? undefined
            : supported.length
              ? undefined
              : t('catalogSettings.languages.any')
        }
        error={typedRefused ? t('catalogSettings.languages.refused') : undefined}
      >
        <TagsInput
          value={supported}
          onValueChange={setSupported}
          disabled={!can}
          aria-invalid={typedRefused || refused.includes('supportedLocales') || undefined}
        >
          {supported.map((code) => (
            <TagsInputItem key={code} value={code} title={format.languageWithCode(code)}>
              <TagsInputItemText className="font-mono" />
              <TagsInputItemDelete
                aria-label={t('catalogSettings.languages.remove', {
                  language: format.languageWithCode(code),
                })}
              />
            </TagsInputItem>
          ))}
          <TagsInputInput
            id="catalog-languages"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onBlur={addTyped}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addTyped();
              } else if (event.key === 'Escape') {
                setTyped('');
                setTypedRefused(false);
              }
            }}
            spellCheck={false}
            placeholder={t('catalogSettings.languages.add')}
            aria-invalid={typedRefused || undefined}
          />
        </TagsInput>
      </FormRow>
      <FormRow
        id="catalog-default-locale"
        label={t('catalogSettings.languages.default')}
        description={t('catalogSettings.languages.defaultHint')}
        error={
          defaultOutside
            ? t('catalogSettings.languages.defaultOutside', {
                language: format.languageWithCode(defaultLocale),
              })
            : refused.includes('defaultLocale')
              ? t('errors.invalid')
              : undefined
        }
      >
        {supported.length ? (
          <NativeSelect
            id="catalog-default-locale"
            className="w-full sm:w-80"
            value={defaultLocale}
            disabled={!can}
            aria-invalid={defaultOutside || undefined}
            onChange={(event) => setDefaultLocale(event.target.value)}
          >
            {defaultOutside && (
              <NativeSelectOption value={defaultLocale} disabled>
                {format.languageWithCode(defaultLocale)}
              </NativeSelectOption>
            )}
            {supported.map((code) => (
              <NativeSelectOption key={code} value={code}>
                {format.languageWithCode(code)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <Input
            id="catalog-default-locale"
            className="w-full font-mono sm:w-80"
            value={defaultLocale}
            disabled={!can}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={refused.includes('defaultLocale') || undefined}
            onChange={(event) => setDefaultLocale(event.target.value)}
            onBlur={() => setDefaultLocale(normalizeLocale(defaultLocale))}
          />
        )}
      </FormRow>
    </SettingsCard>
  );
}

function TimingsCard({ settings }: { settings: CatalogSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveCatalogSettings();
  const [upgrade, setUpgrade] = useState<ChangeTiming>(settings.upgradeTiming);
  const [downgrade, setDowngrade] = useState<ChangeTiming>(settings.downgradeTiming);
  const dirty = upgrade !== settings.upgradeTiming || downgrade !== settings.downgradeTiming;
  const options = CHANGE_TIMINGS.map((value) => ({
    value,
    label: t(`catalogSettings.timings.${value}`),
  }));
  const rows = [
    { id: 'upgrades', value: upgrade, set: setUpgrade },
    { id: 'downgrades', value: downgrade, set: setDowngrade },
  ];
  return (
    <SettingsCard
      title={t('catalogSettings.changes.title')}
      description={t('catalogSettings.changes.lead')}
      {...(can && {
        onSubmit: () =>
          save.mutate({
            ...(upgrade !== settings.upgradeTiming && { upgradeTiming: upgrade }),
            ...(downgrade !== settings.downgradeTiming && { downgradeTiming: downgrade }),
          }),
      })}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-3">
          <p id={`catalog-${row.id}`} className="text-sm">
            {t(`catalogSettings.changes.${row.id}`)}
          </p>
          <SegmentedChoice
            labelledby={`catalog-${row.id}`}
            value={row.value}
            onChange={row.set}
            options={options}
            disabled={!can}
          />
        </div>
      ))}
    </SettingsCard>
  );
}
