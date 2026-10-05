import { URL_TEMPLATE_MAX_LENGTH, URL_TEMPLATE_PROTOCOLS } from './organizations.constants.js';
import { OrganizationsInvalidError } from './errors.js';

// An absolute http(s) URL of the customer's front, with placeholders replaced at send time.
export function assertUrlTemplate(
  field: string,
  template: string,
  placeholders: { required: string[]; allowed: string[] },
): void {
  const counts = placeholders.allowed.map((placeholder) => template.split(placeholder).length - 1);
  const requiredPresent = placeholders.required.every((placeholder) =>
    template.includes(placeholder),
  );
  const anyPresent = counts.some((count) => count > 0);
  if (
    template.length > URL_TEMPLATE_MAX_LENGTH ||
    counts.some((count) => count > 1) ||
    !requiredPresent ||
    !anyPresent
  ) {
    throw new OrganizationsInvalidError(
      `${field} must contain ${placeholders.allowed.join(' or ')} once`,
    );
  }
  let url: URL;
  try {
    url = new URL(
      fillUrlTemplate(template, Object.fromEntries(placeholders.allowed.map((p) => [p, 'x']))),
    );
  } catch {
    throw new OrganizationsInvalidError(`${field} must be an absolute URL`);
  }
  if (!URL_TEMPLATE_PROTOCOLS.includes(url.protocol)) {
    throw new OrganizationsInvalidError(`${field} must be an http(s) URL`);
  }
}

export function fillUrlTemplate(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (url, [placeholder, value]) => url.replace(placeholder, encodeURIComponent(value)),
    template,
  );
}
