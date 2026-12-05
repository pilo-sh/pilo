import { Button } from '@shadcnstack/react/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { Ellipsis, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DetailsList } from '@/components/patterns/DetailsList';
import { MetadataList } from '../MetadataFields';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ActiveBadge, Code, ObjectTile } from '../CatalogParts';
import { PRODUCT_KIND_ICONS } from '../catalog.constants';
import {
  useDeleteProduct,
  useGroups,
  useProduct,
  useProductCustomers,
  useUpdateProduct,
} from '../catalog.queries';
import { activePriceCount, productLocales } from '../catalog.rules';
import type { CatalogProduct, ProductSheetName, ProductTab } from '../catalog.types';
import { ProductEditSheet } from './ProductEditSheet';
import { ProductPricesTab } from './ProductPricesTab';
import { ProductRevisionsTab } from './ProductRevisionsTab';
import { ProductTranslationsTab } from './ProductTranslationsTab';
import { PriceSheet } from './PriceSheet';
import { RevisionSheet } from './RevisionSheet';
import { TranslationSheet } from './TranslationSheet';

// One product: its name, kind, status and facts, then the tab its address names (revisions — the
// product's own address —, prices, translations). A sheet's address opens it over its tab. An unknown product
// goes back to the list.
export function ProductPage({ tab, sheet }: { tab: ProductTab; sheet?: ProductSheetName }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { product: key = '' } = useParams();
  const product = useProduct(key);
  const missing = product.error instanceof ApiError && product.error.code === 'PRODUCT_NOT_FOUND';

  useEffect(() => {
    if (missing) void navigate(routePath('products'), { replace: true });
  }, [missing, navigate]);

  if (!product.data) {
    return (
      <Page
        title={t('products.title')}
        back={{ to: routePath('products'), label: t('products.title') }}
      >
        <QueryState query={product}>{() => null}</QueryState>
      </Page>
    );
  }
  return <ProductView product={product.data} tab={tab} sheet={sheet} />;
}

function ProductView({
  product,
  tab,
  sheet,
}: {
  product: CatalogProduct;
  tab: ProductTab;
  sheet: ProductSheetName | undefined;
}) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const groups = useGroups();
  const customers = useProductCustomers(product.key);
  const update = useUpdateProduct(product.key);
  const remove = useDeleteProduct(product.key);
  const [deleting, setDeleting] = useState(false);
  const params = { product: product.key };
  const group = product.group ? groups.data?.find((one) => one.key === product.group) : undefined;

  const tabPath: Record<ProductTab, string> = {
    revisions: routePath('productRevisions', params),
    prices: routePath('productPrices', params),
    translations: routePath('productTranslations', params),
  };
  const close = (to: string) => () => void navigate(to);
  const details: DetailItem[] = [
    {
      id: 'key',
      label: t('product.details.key'),
      value: <Code>{product.key}</Code>,
      copy: product.key,
    },
    { id: 'kind', label: t('product.details.kind'), value: t(`products.kinds.${product.kind}`) },
    {
      id: 'group',
      label: t('product.group'),
      value: product.group ? (
        <span className="flex flex-col items-start gap-0.5">
          <span>{group?.name ?? product.group}</span>
          {group && (
            <span className="font-mono text-xs text-foreground-secondary">{product.group}</span>
          )}
        </span>
      ) : (
        <span className="text-foreground-secondary">{t('product.details.noGroup')}</span>
      ),
    },
    {
      id: 'customers',
      label: t('product.customers.column'),
      value: customers.data ? (
        <span className="tabular-nums">
          {t('product.customers.organizations', customers.data.organizations, {
            count: customers.data.organizations,
          })}
        </span>
      ) : (
        <span className="text-foreground-secondary">—</span>
      ),
    },
    {
      id: 'visibility',
      label: t('product.details.visibility'),
      value: t(`products.visibilities.${product.visibility}`),
    },
    {
      id: 'metadata',
      label: t('metadata.title'),
      value: <MetadataList metadata={product.metadata} />,
    },
    {
      id: 'revision',
      label: t('product.details.revision'),
      value: (
        <span className="tabular-nums">
          {t('products.revisionNumber', { number: product.currentRevision })}
        </span>
      ),
    },
    {
      id: 'created',
      label: t('product.details.created'),
      value: <span className="tabular-nums">{formatDate(locale, product.createdAt)}</span>,
    },
    ...(product.updatedAt
      ? [
          {
            id: 'updated',
            label: t('product.details.updated'),
            value: <span className="tabular-nums">{formatDate(locale, product.updatedAt)}</span>,
          },
        ]
      : []),
  ];

  return (
    <Page
      title={
        <span className="flex min-w-0 items-center gap-3">
          <ObjectTile icon={PRODUCT_KIND_ICONS[product.kind]} size="lg" />
          <span className="min-w-0 break-words">{product.name}</span>
        </span>
      }
      description={product.active ? undefined : t('product.inactiveLead')}
      badges={
        <>
          <StatusBadge tone="neutral">{t(`products.kinds.${product.kind}`)}</StatusBadge>
          <ActiveBadge
            active={product.active}
            label={t(product.active ? 'products.active' : 'products.inactive')}
          />
        </>
      }
      back={{ to: routePath('products'), label: t('products.title') }}
      actions={
        can && (
          <>
            <Button variant="outline" asChild>
              <Link to={routePath('productEdit', params)}>
                <Pencil aria-hidden="true" />
                {t('product.edit')}
              </Link>
            </Button>
            <Button
              variant="outline"
              disabled={update.isPending}
              onClick={() => update.mutate({ active: !product.active })}
            >
              {t(product.active ? 'product.deactivate' : 'product.activate')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t('product.more')}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                  {t('product.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )
      }
    >
      {update.error ? <ErrorAlert error={update.error} /> : null}

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div className="flex min-w-0 flex-col gap-7">
          <PageTabs
            label={product.name}
            active={tab}
            tabs={[
              {
                id: 'revisions',
                to: tabPath.revisions,
                label: t('product.tabs.revisions'),
                count: product.revisions.length,
              },
              {
                id: 'prices',
                to: tabPath.prices,
                label: t('product.tabs.prices'),
                count: activePriceCount(product),
              },
              {
                id: 'translations',
                to: tabPath.translations,
                label: t('product.tabs.translations'),
                count: productLocales(product).length,
              },
            ]}
          />

          {tab === 'revisions' && <ProductRevisionsTab product={product} />}
          {tab === 'prices' && <ProductPricesTab product={product} />}
          {tab === 'translations' && <ProductTranslationsTab product={product} />}
        </div>
        <aside className="lg:sticky lg:top-6">
          <DetailsList title={t('product.details.title')} items={details} />
        </aside>
      </div>

      {can && (
        <>
          <ProductEditSheet
            key={`edit-${sheet === 'edit'}`}
            product={product}
            open={sheet === 'edit'}
            onClose={close(tabPath.revisions)}
          />
          <RevisionSheet
            key={`revision-${sheet === 'revision'}`}
            product={product}
            open={sheet === 'revision'}
            onClose={close(tabPath.revisions)}
          />
          <PriceSheet
            key={`price-${sheet === 'price'}`}
            product={product}
            open={sheet === 'price'}
            onClose={close(tabPath.prices)}
          />
          {sheet === 'translation' && <TranslationSheet product={product} />}
        </>
      )}

      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          setDeleting(open);
          if (!open) remove.reset();
        }}
        title={t('productDelete.title', { name: product.name })}
        description={t('productDelete.lead')}
        confirmLabel={t('productDelete.submit')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => void navigate(routePath('products'), { replace: true }),
          })
        }
      />
    </Page>
  );
}
