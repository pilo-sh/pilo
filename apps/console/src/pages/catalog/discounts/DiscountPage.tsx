import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { Archive, Ellipsis, Pencil, Plus, Ticket, TicketPercent } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { DetailsList } from '@/components/patterns/DetailsList';
import { Page, Section } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import type { DataColumn, DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ObjectTile } from '../CatalogParts';
import { useProducts } from '../catalog.queries';
import { DiscountSheet } from './DiscountSheet';
import { DiscountStatusBadge, RedemptionsCell, useDiscountLabels } from './DiscountParts';
import { PromotionCodeSheet } from './PromotionCodeSheet';
import { useArchiveDiscount, useArchivePromotionCode, useDiscount } from './discounts.queries';
import type { Discount, DiscountSheet as SheetName, PromotionCode } from './discounts.types';

// One discount: what it takes off and for how long, its promotion codes (each with its own limit
// and expiry), the products it applies to, and its details on the right. Owners and admins change
// it, add and change codes, and archive either; an archived discount takes no new code. The
// "edit", "new code" and "edit code" routes open their sheet over the page. An unknown discount
// goes back to the list.
export function DiscountPage({ sheet }: { sheet?: SheetName }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { discount: id = '', code } = useParams();
  const discount = useDiscount(id);
  const missing =
    discount.error instanceof ApiError && discount.error.code === 'DISCOUNT_NOT_FOUND';

  useEffect(() => {
    if (missing) void navigate(routePath('discounts'), { replace: true });
  }, [missing, navigate]);

  if (!discount.data) {
    return (
      <Page
        title={t('discounts.title')}
        back={{ to: routePath('discounts'), label: t('discounts.title') }}
      >
        <QueryState query={discount}>{() => null}</QueryState>
      </Page>
    );
  }
  return <DiscountView discount={discount.data} sheet={sheet} codeId={code} />;
}

function DiscountView({
  discount,
  sheet,
  codeId,
}: {
  discount: Discount;
  sheet?: SheetName;
  codeId?: string;
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const writable = useCan('write');
  const labels = useDiscountLabels();
  const products = useProducts();
  const archive = useArchiveDiscount(discount.id);
  const archiveCode = useArchivePromotionCode();
  const [confirming, setConfirming] = useState<'discount' | PromotionCode>();
  const pagePath = routePath('discount', { discount: discount.id });
  const archived = discount.status === 'ARCHIVED';
  const editedCode = discount.codes.find((one) => one.id === codeId);
  const codes = discount.codes.toSorted(
    (a, b) => Number(a.status === 'ARCHIVED') - Number(b.status === 'ARCHIVED'),
  );

  if (sheet && (!writable || (archived && sheet !== 'editCode'))) {
    return <Navigate to={pagePath} replace />;
  }
  if (sheet === 'editCode' && !editedCode) return <Navigate to={pagePath} replace />;

  const close = () => void navigate(pagePath);
  const closeConfirm = (open: boolean) => {
    if (open) return;
    setConfirming(undefined);
    archive.reset();
    archiveCode.reset();
  };

  const productNames = new Map((products.data ?? []).map((one) => [one.id, one]));

  const details: DetailItem[] = [
    {
      id: 'id',
      label: t('discounts.details.id'),
      value: <span className="font-mono text-[13px]">{discount.id}</span>,
      copy: discount.id,
    },
    { id: 'value', label: t('discounts.details.value'), value: labels.value(discount) },
    { id: 'duration', label: t('discounts.details.duration'), value: labels.duration(discount) },
    {
      id: 'redemptions',
      label: t('discounts.details.redemptions'),
      value: (
        <RedemptionsCell
          redemptions={discount.redemptions}
          max={discount.maxRedemptions}
          align="start"
        />
      ),
    },
    {
      id: 'expires',
      label: t('discounts.details.expires'),
      value: labels.expiry(discount.expiresAt),
    },
    {
      id: 'created',
      label: t('discounts.details.created'),
      value: <span className="tabular-nums">{formatDateTime(locale, discount.createdAt)}</span>,
    },
    ...(discount.archivedAt
      ? [
          {
            id: 'archived',
            label: t('discounts.details.archived'),
            value: (
              <span className="tabular-nums">{formatDateTime(locale, discount.archivedAt)}</span>
            ),
          },
        ]
      : []),
  ];

  const codeColumns: DataColumn<PromotionCode>[] = [
    {
      id: 'code',
      header: t('discounts.codes.columns.code'),
      cell: (one) => (
        <span className="flex items-center gap-1">
          <span className="font-mono text-[13px] font-medium">{one.code}</span>
          <CopyButton
            value={one.code}
            label={t('patterns.copy')}
            copiedLabel={t('patterns.copied')}
            variant="ghost"
            size="xs"
            className="px-1 [&>span]:sr-only"
          />
        </span>
      ),
    },
    {
      id: 'redemptions',
      header: t('discounts.codes.columns.redemptions'),
      numeric: true,
      cell: (one) => <RedemptionsCell redemptions={one.redemptions} max={one.maxRedemptions} />,
    },
    {
      id: 'expires',
      header: t('discounts.codes.columns.expires'),
      cell: (one) => (
        <span className="whitespace-nowrap text-foreground-secondary tabular-nums">
          {labels.expiry(one.expiresAt)}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('discounts.codes.columns.status'),
      cell: (one) => <DiscountStatusBadge status={one.status} expiresAt={one.expiresAt} />,
    },
    ...(writable
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('discounts.codes.columns.actions')}</span>,
            className: 'w-10 text-right',
            cell: (one: PromotionCode) =>
              one.status === 'ACTIVE' ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('discounts.codes.more', { code: one.code })}
                    >
                      <Ellipsis aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link to={routePath('discountCode', { discount: discount.id, code: one.id })}>
                        <Pencil aria-hidden="true" />
                        {t('discounts.codes.edit')}
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(one)}>
                      <Archive aria-hidden="true" />
                      {t('discounts.codes.archive')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null,
          },
        ]
      : []),
  ];

  const newCode =
    writable && !archived ? (
      <Button variant="outline" size="sm" asChild>
        <Link to={routePath('discountCodeNew', { discount: discount.id })}>
          <Plus aria-hidden="true" />
          {t('discounts.codes.add')}
        </Link>
      </Button>
    ) : undefined;

  return (
    <Page
      title={
        <span className="flex items-center gap-3">
          <ObjectTile icon={TicketPercent} size="lg" />
          {discount.name}
        </span>
      }
      badges={<DiscountStatusBadge status={discount.status} expiresAt={discount.expiresAt} />}
      description={`${labels.value(discount)} · ${labels.duration(discount)} · ${labels.products(discount)}`}
      back={{ to: routePath('discounts'), label: t('discounts.title') }}
      actions={
        writable &&
        !archived && (
          <>
            <Button variant="outline" asChild>
              <Link to={routePath('discountEdit', { discount: discount.id })}>
                <Pencil aria-hidden="true" />
                {t('discounts.edit')}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t('discounts.more')}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setConfirming('discount')}>
                  <Archive aria-hidden="true" />
                  {t('discounts.archive')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )
      }
    >
      {archived && (
        <Alert>
          <Archive aria-hidden="true" />
          <AlertDescription>{t('discounts.archivedLead')}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div className="flex min-w-0 flex-col gap-9">
          <Section
            title={t('discounts.codes.title')}
            description={t('discounts.codes.lead')}
            actions={discount.codes.length ? newCode : undefined}
          >
            <DataTable
              columns={codeColumns}
              rows={codes}
              rowKey={(one) => one.id}
              empty={{
                icon: Ticket,
                title: t('discounts.codes.emptyTitle'),
                description: t(
                  archived ? 'discounts.codes.emptyArchived' : 'discounts.codes.emptyLead',
                ),
                action: newCode,
              }}
            />
          </Section>

          <Section title={t('discounts.appliesTo')}>
            {discount.productIds.length === 0 ? (
              <p className="text-sm text-foreground-secondary">{t('discounts.appliesToAll')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {discount.productIds.map((productId) => {
                  const product = productNames.get(productId);
                  return (
                    <li
                      key={productId}
                      className="flex items-baseline justify-between gap-4 py-2.5"
                    >
                      {product ? (
                        <Link
                          to={routePath('product', { product: product.key })}
                          className="text-sm font-medium text-brand-text hover:underline"
                        >
                          {product.name}
                        </Link>
                      ) : (
                        <span className="text-sm text-foreground-secondary">
                          {t('discounts.unknownProduct')}
                        </span>
                      )}
                      <span className="font-mono text-xs text-foreground-secondary">
                        {product?.key ?? productId}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
        <aside className="lg:sticky lg:top-6">
          <DetailsList title={t('discounts.details.title')} items={details} />
        </aside>
      </div>

      {writable && !archived && (
        <DiscountSheet
          key={`edit-${sheet === 'edit'}-${discount.updatedAt}`}
          discount={discount}
          open={sheet === 'edit'}
          onClose={close}
        />
      )}
      {writable && (
        <PromotionCodeSheet
          key={`code-${sheet}-${codeId ?? ''}-${editedCode?.updatedAt ?? ''}`}
          discount={discount}
          code={sheet === 'editCode' ? editedCode : undefined}
          open={sheet === 'newCode' || sheet === 'editCode'}
          onClose={close}
        />
      )}

      <ConfirmDialog
        open={confirming === 'discount'}
        onOpenChange={closeConfirm}
        title={t('discounts.archiveDialog.title')}
        description={t('discounts.archiveDialog.lead', { name: discount.name })}
        confirmLabel={t('discounts.archiveDialog.submit')}
        destructive
        pending={archive.isPending}
        error={archive.error}
        onConfirm={() => archive.mutate(undefined, { onSuccess: () => setConfirming(undefined) })}
      />
      <ConfirmDialog
        open={typeof confirming === 'object'}
        onOpenChange={closeConfirm}
        title={t('discounts.codes.archiveDialog.title')}
        description={t('discounts.codes.archiveDialog.lead', {
          code: typeof confirming === 'object' ? confirming.code : '',
        })}
        confirmLabel={t('discounts.codes.archiveDialog.submit')}
        destructive
        pending={archiveCode.isPending}
        error={archiveCode.error}
        onConfirm={() => {
          if (typeof confirming !== 'object') return;
          archiveCode.mutate(confirming.id, { onSuccess: () => setConfirming(undefined) });
        }}
      />
    </Page>
  );
}
