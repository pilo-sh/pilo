import { URL_TEMPLATE_MAX_LENGTH } from './organizations.constants';
import type { FirstVisit, OrganizationSettings, UrlTemplateRule } from './organizations.types';

// Whether the API takes an address (assertUrlTemplate): its required placeholders, at least one
// allowed, none twice, and an absolute http(s) URL once they are filled.
export function isUrlTemplate(template: string, rule: UrlTemplateRule): boolean {
  const counts = rule.allowed.map((placeholder) => template.split(placeholder).length - 1);
  if (
    template.length > URL_TEMPLATE_MAX_LENGTH ||
    counts.some((count) => count > 1) ||
    !counts.some((count) => count > 0) ||
    !rule.required.every((placeholder) => template.includes(placeholder))
  ) {
    return false;
  }
  try {
    const url = new URL(
      rule.allowed.reduce((filled, placeholder) => filled.replace(placeholder, 'x'), template),
    );
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

// An empty address turns its feature off; a filled one must follow its rule.
export function urlRefused(value: string, rule: UrlTemplateRule): boolean {
  return value.trim() !== '' && !isUrlTemplate(value.trim(), rule);
}

export function firstVisitOf(settings: OrganizationSettings): FirstVisit {
  if (settings.autoCreateOrganization) return 'team';
  return settings.ensurePersonalOrganization ? 'personal' : 'nothing';
}

// Whether a first visit choice is open with the kinds of organization turned on.
export function firstVisitAllowed(
  visit: FirstVisit,
  kinds: { team: boolean; personal: boolean },
): boolean {
  return visit === 'nothing' || kinds[visit];
}
