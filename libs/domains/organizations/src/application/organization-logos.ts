import { createHash } from 'node:crypto';
import { encodeRandom } from '@pilo/ids';
import { readLogoImage } from '../domain/logo-image.js';
import type { Organization } from '../domain/organization.js';
import {
  ORGANIZATION_LOGO_ID_LENGTH,
  ORGANIZATION_LOGO_ID_PATTERN,
  ORGANIZATION_LOGO_ID_PREFIX,
} from '../domain/organizations.constants.js';
import { OrganizationLogoNotFoundError } from '../domain/errors.js';
import type {
  Clock,
  OrganizationLogoStore,
  OrganizationRepository,
  StoredLogo,
} from './organizations.types.js';

// An organization's logo (ADR-026): an uploaded image Pilo stores and serves, the application's
// own address, or none. Shared by the runtime and admin use cases, which decide who may change it.
export class OrganizationLogos {
  constructor(
    private readonly logos: OrganizationLogoStore,
    private readonly organizations: OrganizationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // Read, stripped of its metadata, stored under a new public id: the previous address stops
  // answering.
  async upload(organization: Organization, bytes: Buffer): Promise<void> {
    const image = readLogoImage(bytes);
    const now = this.clock();
    const logo: StoredLogo = {
      id: `${ORGANIZATION_LOGO_ID_PREFIX}_${encodeRandom(ORGANIZATION_LOGO_ID_LENGTH)}`,
      contentType: image.contentType,
      bytes: image.bytes,
      digest: createHash('sha256').update(image.bytes).digest('hex'),
      createdAt: now,
    };
    await this.logos.replace(organization.id, logo);
    organization.useUploadedLogo(logo.id, now);
    await this.organizations.save(organization);
  }

  // The application's own address, or none: a stored image is deleted.
  async useAddress(organization: Organization, url: string | null): Promise<void> {
    organization.useLogoAddress(url, this.clock());
    await this.logos.remove(organization.id);
    await this.organizations.save(organization);
  }

  // The public route: an unknown id, a removed logo and a deleted organization's alike.
  async read(logoId: string): Promise<StoredLogo> {
    const logo = ORGANIZATION_LOGO_ID_PATTERN.test(logoId)
      ? await this.logos.findPresented(logoId)
      : null;
    if (!logo) {
      throw new OrganizationLogoNotFoundError();
    }
    return logo;
  }
}
