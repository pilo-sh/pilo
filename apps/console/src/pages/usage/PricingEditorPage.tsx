import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page, Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { RuleConditions } from './RuleConditions';
import { Code } from './UsageParts';
import { MAX_RULES_PER_VERSION } from './usage.constants';
import { useMeters, usePricingVersions, usePublishPricing } from './usage.queries';
import {
  compareRules,
  formatCredits,
  pricingChanges,
  ruleForm,
  ruleInput,
  ruleProblems,
  ruleTarget,
  ruleTies,
  sortedDimensions,
} from './usage.rules';
import type {
  PricingChange,
  PricingRule,
  PricingRuleForm,
  PricingVersion,
  UsageMeter,
} from './usage.types';

// Writing the next pricing version, for owners and admins (a read-only admin goes back to the
// versions). The editor starts once the versions and the meters are read.
export function PricingEditorPage() {
  const { t } = useI18n();
  const can = useCan('write');
  const versions = usePricingVersions();
  const meters = useMeters();

  if (!can) return <Navigate to={routePath('pricing')} replace />;
  const failed = versions.error ?? meters.error;
  if (failed || !versions.data || !meters.data) {
    return (
      <Page
        title={t('pricingEditor.title')}
        back={{ to: routePath('pricing'), label: t('pricing.back') }}
      >
        {failed ? (
          <ErrorAlert
            error={failed}
            onRetry={() => void Promise.all([versions.refetch(), meters.refetch()])}
          />
        ) : null}
      </Page>
    );
  }
  return <PricingEditor current={versions.data[0]} meters={meters.data} />;
}

// The rules of the next version, starting from the one in force: a meter, its conditions, the
// credits per unit and a priority per rule. A changed rate shows on its row; publishing sends
// all the rules, once the changes are read and confirmed. Rules the API would refuse are marked.
function PricingEditor({
  current,
  meters,
}: {
  current: PricingVersion | undefined;
  meters: readonly UsageMeter[];
}) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const publish = usePublishPricing();
  const [rows, setRows] = useState<PricingRuleForm[]>(() =>
    (current?.rules ?? []).toSorted(compareRules).map((rule) => ruleForm(rule)),
  );
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const next = (current?.number ?? 0) + 1;
  const leave = () => void navigate(routePath('pricing'));

  const inputs = useMemo(
    () =>
      rows.flatMap((row) => {
        const rule = ruleInput(row);
        return rule && row.meter ? [rule] : [];
      }),
    [rows],
  );
  const changes = useMemo(() => pricingChanges(current?.rules ?? [], inputs), [current, inputs]);
  const ties = useMemo(() => ruleTies(rows), [rows]);
  const tied = new Set(ties.flat());
  const invalid = rows.some((row) => ruleProblems(row).length > 0) || ties.length > 0;
  const problems = (row: PricingRuleForm) => (checked ? ruleProblems(row) : []);
  const before = (row: PricingRuleForm): PricingRule | undefined => {
    const input = ruleInput(row);
    return input && current?.rules.find((rule) => ruleTarget(rule) === ruleTarget(input));
  };
  const rowNumber = (row: PricingRuleForm) => rows.indexOf(row) + 1;

  const change = (uid: string, patch: Partial<PricingRuleForm>) =>
    setRows((list) => list.map((row) => (row.uid === uid ? { ...row, ...patch } : row)));
  const addRule = () => setRows((list) => [...list, ruleForm()]);
  const removeRule = (uid: string) => setRows((list) => list.filter((row) => row.uid !== uid));
  const review = () => {
    setChecked(true);
    if (!invalid && changes.length) {
      publish.reset();
      setConfirming(true);
    }
  };
  const confirm = () => publish.mutate(inputs, { onSuccess: leave });

  const rowMark = (row: PricingRuleForm) => {
    if (tied.has(row.uid)) return <Badge variant="danger">{t('usageForms.tie')}</Badge>;
    const from = before(row);
    const input = ruleInput(row);
    if (from && input && from.rate !== input.rate) {
      return (
        <Badge variant="warning">
          {t('pricingEditor.changed', {
            from: formatCredits(locale, from.rate),
            to: formatCredits(locale, input.rate),
          })}
        </Badge>
      );
    }
    if (row.meter && input && !from) return <Badge variant="info">{t('pricingEditor.new')}</Badge>;
    return null;
  };

  return (
    <Page
      title={t('pricingEditor.title')}
      description={
        current
          ? t('pricingEditor.lead', { current: current.number, next })
          : t('pricingEditor.leadFirst', { next })
      }
      back={{ to: routePath('pricing'), label: t('pricing.back') }}
    >
      {meters.length === 0 && (
        <Alert>
          <AlertTitle>{t('usageForms.noMeter.title')}</AlertTitle>
          <AlertDescription>
            <Link to={routePath('meterNew')} className="font-medium underline underline-offset-2">
              {t('usageForms.noMeter.action')}
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <Section
        title={t('pricing.rules')}
        actions={
          rows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length >= MAX_RULES_PER_VERSION}
              onClick={addRule}
            >
              <Plus aria-hidden="true" />
              {t('pricingEditor.addRule')}
            </Button>
          )
        }
      >
        <DataTable<PricingRuleForm>
          columns={[
            {
              id: 'meter',
              header: t('pricing.meter'),
              className: 'w-52 align-top',
              cell: (row) => (
                <NativeSelect
                  className="w-full [&>select]:w-full [&>select]:font-mono"
                  value={row.meter}
                  onChange={(event) => change(row.uid, { meter: event.target.value })}
                  aria-label={t('pricingEditor.meterRow', { row: rowNumber(row) })}
                  aria-invalid={problems(row).includes('meter') || undefined}
                >
                  <NativeSelectOption value="" disabled>
                    {t('pricingEditor.chooseMeter')}
                  </NativeSelectOption>
                  {meters.map((meter) => (
                    <NativeSelectOption key={meter.key} value={meter.key}>
                      {meter.key}
                      {meter.active ? '' : ` (${t('meters.inactive')})`}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ),
            },
            {
              id: 'when',
              header: t('pricing.when'),
              className: 'whitespace-normal align-top',
              cell: (row) => (
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-56 flex-1">
                    <RuleConditions
                      conditions={row.dimensions}
                      row={rowNumber(row)}
                      onChange={(dimensions) => change(row.uid, { dimensions })}
                    />
                  </div>
                  <div className="flex min-h-9 items-center">{rowMark(row)}</div>
                </div>
              ),
            },
            {
              id: 'rate',
              header: t('pricing.rate'),
              className: 'w-36 align-top',
              cell: (row) => (
                <Input
                  value={row.rate}
                  onChange={(event) => change(row.uid, { rate: event.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular-nums"
                  placeholder="0.01"
                  aria-label={t('pricingEditor.rateRow', { row: rowNumber(row) })}
                  aria-invalid={problems(row).includes('rate') || undefined}
                />
              ),
            },
            {
              id: 'priority',
              header: t('pricing.priority'),
              className: 'w-24 align-top',
              cell: (row) => (
                <Input
                  value={row.priority}
                  onChange={(event) => change(row.uid, { priority: event.target.value })}
                  inputMode="numeric"
                  autoComplete="off"
                  className="tabular-nums"
                  aria-label={t('pricingEditor.priorityRow', { row: rowNumber(row) })}
                  aria-invalid={problems(row).includes('priority') || undefined}
                />
              ),
            },
            {
              id: 'remove',
              header: <span className="sr-only">{t('pricingEditor.remove')}</span>,
              className: 'w-12 text-right align-top',
              cell: (row) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('pricingEditor.removeRow', { row: rowNumber(row) })}
                  onClick={() => removeRule(row.uid)}
                >
                  <X aria-hidden="true" />
                </Button>
              ),
            },
          ]}
          rows={rows}
          rowKey={(row) => row.uid}
          empty={{
            title: t('pricingEditor.rulesCount', 0),
            description: t('pricing.empty.lead'),
            action: (
              <Button type="button" variant="outline" onClick={addRule}>
                <Plus aria-hidden="true" />
                {t('pricingEditor.addRule')}
              </Button>
            ),
          }}
        />
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
        <div className="flex min-w-60 flex-1 flex-col gap-1 text-[13px]">
          <p className="text-foreground-secondary" role="status">
            {current
              ? t('pricingEditor.changes', changes.length, { current: current.number })
              : t('pricingEditor.rulesCount', inputs.length)}{' '}
            · {t('pricingEditor.tieRule')}
          </p>
          {ties.length > 0 ? (
            <p className="text-destructive" role="alert">
              {t('pricingEditor.ties', ties.length)}
            </p>
          ) : checked && invalid ? (
            <p className="text-destructive" role="alert">
              {t('errors.invalid')}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" onClick={leave}>
            {t('pricingEditor.cancel')}
          </Button>
          <Button type="button" disabled={!changes.length} onClick={review}>
            {t('pricingEditor.publish', { number: next })}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('pricingPublish.title', { number: next })}
        description={t('pricingPublish.lead', { number: next })}
        confirmLabel={t('pricingPublish.submit', { number: next })}
        pending={publish.isPending}
        error={publish.error}
        onConfirm={confirm}
      >
        <ChangeList changes={changes} />
      </ConfirmDialog>
    </Page>
  );
}

// What publishing changes, rule by rule.
function ChangeList({ changes }: { changes: readonly PricingChange[] }) {
  const { t, locale } = useI18n();
  const describe = (change: PricingChange) => {
    if (change.kind === 'added' && change.to) {
      return t('pricingPublish.added', { rate: formatCredits(locale, change.to.rate) });
    }
    if (change.kind === 'changed' && change.from && change.to) {
      return change.from.rate === change.to.rate
        ? t('pricingPublish.priority', { from: change.from.priority, to: change.to.priority })
        : t('pricingPublish.rate', {
            from: formatCredits(locale, change.from.rate),
            to: formatCredits(locale, change.to.rate),
          });
    }
    return t('pricingPublish.removed');
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border px-3 py-2.5">
      <p className="text-[13px] text-foreground-secondary">
        {t('pricingPublish.changes', changes.length)}
      </p>
      <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto text-sm">
        {changes.map((change) => {
          const conditions = sortedDimensions(change.dimensions)
            .map(([key, value]) => `${key} = ${value}`)
            .join(', ');
          return (
            <li key={`${change.kind}:${ruleTarget(change)}`}>
              <Code>{change.meter}</Code>
              {conditions && (
                <span className="font-mono text-xs text-foreground-secondary"> · {conditions}</span>
              )}
              <span className="ml-1.5">{describe(change)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
