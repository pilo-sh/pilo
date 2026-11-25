import {
  DIMENSION_KEY_PATTERN,
  DIMENSION_VALUE_MAX_LENGTH,
  MAX_DIMENSIONS,
  PRIORITY_PATTERN,
  RATE_MAX,
  RATE_PATTERN,
} from '~/console.constants';
import type { PricingChange, PricingRule, PricingRuleForm } from '~/console.types';

// The conditions of a rule, sorted by key.
export const sortedDimensions = (dimensions: Record<string, string>) =>
  Object.entries(dimensions).toSorted(([a], [b]) => a.localeCompare(b));

// What a rule applies to: its meter and conditions, whatever its rate.
export const ruleTarget = (rule: Pick<PricingRule, 'meter' | 'dimensions'>) =>
  `${rule.meter}|${JSON.stringify(sortedDimensions(rule.dimensions))}`;

// A rule's place: by meter, then the less specific first, then by conditions.
export function compareRules(a: PricingRule, b: PricingRule): number {
  return (
    a.meter.localeCompare(b.meter) ||
    Object.keys(a.dimensions).length - Object.keys(b.dimensions).length ||
    JSON.stringify(sortedDimensions(a.dimensions)).localeCompare(
      JSON.stringify(sortedDimensions(b.dimensions)),
    )
  );
}

let nextUid = 1;
export function ruleForm(rule?: PricingRule): PricingRuleForm {
  return {
    uid: nextUid++,
    meter: rule?.meter ?? '',
    dimensions: rule
      ? sortedDimensions(rule.dimensions).map(([key, value]) => ({ key, value }))
      : [],
    rate: rule ? String(rule.rate) : '',
    priority: String(rule?.priority ?? 0),
  };
}

// A typed rule as the API takes it; undefined while a field is not a number.
export function ruleInput(form: PricingRuleForm): PricingRule | undefined {
  const rate = Number(form.rate.trim().replace(',', '.'));
  const priority = Number(form.priority.trim());
  if (!RATE_PATTERN.test(form.rate.trim()) || !PRIORITY_PATTERN.test(form.priority.trim())) {
    return undefined;
  }
  return {
    meter: form.meter,
    dimensions: Object.fromEntries(form.dimensions.map(({ key, value }) => [key, value])),
    rate,
    priority,
  };
}

// A condition typed as « key = value » (or « key=value »).
export function parseCondition(typed: string): { key: string; value: string } | undefined {
  const at = typed.indexOf('=');
  if (at < 0) {
    return undefined;
  }
  const key = typed.slice(0, at).trim().toLowerCase();
  const value = typed.slice(at + 1).trim();
  return DIMENSION_KEY_PATTERN.test(key) && value && value.length <= DIMENSION_VALUE_MAX_LENGTH
    ? { key, value }
    : undefined;
}

export const canAddCondition = (form: PricingRuleForm) => form.dimensions.length < MAX_DIMENSIONS;

// What the API would refuse in one rule: no meter, a rate that is not a credit amount, a
// priority that is not a whole number.
export function ruleProblems(form: PricingRuleForm): string[] {
  const rate = Number(form.rate.trim().replace(',', '.'));
  return [
    ...(form.meter ? [] : ['meter']),
    ...(RATE_PATTERN.test(form.rate.trim()) && rate <= RATE_MAX ? [] : ['rate']),
    ...(PRIORITY_PATTERN.test(form.priority.trim()) && Number.isSafeInteger(Number(form.priority))
      ? []
      : ['priority']),
  ];
}

// Two rules that could both apply to one event line with the same number of conditions and the
// same priority: the API refuses them (libs/domains/usage, pricing-version.ts). The same meter and
// conditions twice is refused too: one of them would never apply.
export function ruleTies(forms: readonly PricingRuleForm[]): [number, number][] {
  const rules = forms.flatMap((form) => {
    const rule = ruleInput(form);
    return rule && form.meter ? [{ uid: form.uid, rule }] : [];
  });
  return rules.flatMap(({ uid, rule: a }, index) =>
    rules.slice(index + 1).flatMap(({ uid: other, rule: b }) => {
      const compatible =
        a.meter === b.meter &&
        Object.entries(a.dimensions).every(
          ([key, value]) => b.dimensions[key] === undefined || b.dimensions[key] === value,
        );
      const tie =
        compatible &&
        Object.keys(a.dimensions).length === Object.keys(b.dimensions).length &&
        (a.priority === b.priority || ruleTarget(a) === ruleTarget(b));
      return tie ? [[uid, other] as [number, number]] : [];
    }),
  );
}

// What publishing changes from the version in force: rules added, removed, or whose rate or
// priority changed (a rule is known by its meter and conditions).
export function pricingChanges(
  before: readonly PricingRule[],
  after: readonly PricingRule[],
): PricingChange[] {
  const previous = new Map(before.map((rule) => [ruleTarget(rule), rule]));
  const next = new Map(after.map((rule) => [ruleTarget(rule), rule]));
  const changes: PricingChange[] = [];
  for (const [target, to] of next) {
    const from = previous.get(target);
    if (!from) {
      changes.push({ kind: 'added', meter: to.meter, dimensions: to.dimensions, to });
    } else if (from.rate !== to.rate || from.priority !== to.priority) {
      changes.push({ kind: 'changed', meter: to.meter, dimensions: to.dimensions, from, to });
    }
  }
  for (const [target, from] of previous) {
    if (!next.has(target)) {
      changes.push({ kind: 'removed', meter: from.meter, dimensions: from.dimensions, from });
    }
  }
  return changes;
}

// A version's publication date and time.
export const publishedAt = (at: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at));
