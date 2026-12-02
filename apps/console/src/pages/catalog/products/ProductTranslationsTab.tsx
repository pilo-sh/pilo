import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import type { ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { Code } from '../CatalogParts';
import { REVISION_QUERY_PARAM } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import { useCatalogSettings } from '../catalog.queries';
import { revisionLocales, revisionsByNumber } from '../catalog.rules';
import type { CatalogProduct, CatalogTranslation, TranslationRow } from '../catalog.types';

// What customers read on pricing pages, for one revision (the current one first): one row per
// language of the catalog settings, and any other the revision is translated into. Without a
// translation, customers see the internal name. Owners and admins write or correct each one. The
// revision shown is in the address (`?revision=`, or the translation's own path under its sheet).
export function ProductTranslationsTab({ product }: { product: CatalogProduct }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const format = useCatalogFormat();
  const settings = useCatalogSettings();
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const asked = Number(params.revision ?? search.get(REVISION_QUERY_PARAM));
  const number = product.revisions.some((one) => one.number === asked)
    ? asked
    : product.currentRevision;
  const revision = product.revisions.find((one) => one.number === number);
  const rows: TranslationRow[] = revision
    ? revisionLocales(revision, settings.data).map((code) => ({
        code,
        translation: revision.translations.find((one) => one.locale === code),
      }))
    : [];

  const write = (code: string) =>
    routePath('productTranslation', { product: product.key, revision: number, locale: code });
  const columns: DataColumn<TranslationRow>[] = [
    {
      id: 'language',
      header: t('product.translations.language'),
      cell: (row) => (
        <span className="flex items-center gap-2">
          <span className="font-medium">{format.language(row.code)}</span>
          <Code>{row.code}</Code>
        </span>
      ),
    },
    {
      id: 'name',
      header: t('productNew.name'),
      cell: (row) => muted(row.translation, row.translation?.name),
    },
    {
      id: 'short',
      header: t('product.translations.shortDescription'),
      cell: (row) =>
        row.translation ? (
          <span className="line-clamp-2 break-words">
            {row.translation.shortDescription ?? '—'}
          </span>
        ) : (
          <span className="text-foreground-secondary">{t('product.translations.missing')}</span>
        ),
    },
    {
      id: 'highlights',
      header: t('product.translations.highlights'),
      numeric: true,
      cell: (row) => muted(row.translation, row.translation?.highlights.length),
      className: 'tabular-nums',
    },
    {
      id: 'updated',
      header: t('product.translations.updated'),
      cell: (row) => muted(row.translation, formatDate(locale, row.translation?.updatedAt)),
    },
    ...(can
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('product.translations.actions')}</span>,
            className: 'text-right',
            cell: (row: TranslationRow) =>
              row.translation ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-brand-text hover:text-brand-text"
                  asChild
                >
                  <Link
                    to={write(row.code)}
                    aria-label={t('product.translations.editNamed', {
                      language: format.language(row.code),
                    })}
                  >
                    {t('product.translations.edit')}
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    to={write(row.code)}
                    aria-label={t('product.translations.translateNamed', {
                      language: format.language(row.code),
                    })}
                  >
                    {t('product.translations.translate')}
                  </Link>
                </Button>
              ),
          },
        ]
      : []),
  ];

  return (
    <Section
      title={t('product.translations.title', { number })}
      description={t('product.translations.lead')}
      actions={
        <NativeSelect
          className="w-full sm:w-56"
          value={String(number)}
          aria-label={t('product.revisions.revision')}
          onChange={(event) =>
            setSearch({ [REVISION_QUERY_PARAM]: event.target.value }, { replace: true })
          }
        >
          {revisionsByNumber(product).map((one) => (
            <NativeSelectOption key={one.number} value={one.number}>
              {t(
                one.number === product.currentRevision
                  ? 'product.translations.currentOption'
                  : 'products.revisionNumber',
                { number: one.number },
              )}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      }
    >
      <DataTable
        columns={columns}
        rows={settings.isPending ? undefined : rows}
        rowKey={(row) => row.code}
        loading={settings.isPending}
        empty={{ title: t('product.translations.none') }}
      />
      <p className="text-[13px] text-foreground-secondary">{t('product.translations.foot')}</p>
    </Section>
  );
}

// A translated language's value, or a dash.
function muted(stored: CatalogTranslation | undefined, value: ReactNode): ReactNode {
  return stored ? value : <span className="text-muted-foreground">—</span>;
}
