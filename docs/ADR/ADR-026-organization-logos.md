# ADR-026 — Organization logos, stored in PostgreSQL

## Status

Accepted with Issue #477. Builds on ADR-013 (audiences), ADR-015 (one image, every instance upgraded in place) and the row level security of #324. Adds no infrastructure service.

## Context

An organization has an id, a kind and a name. Applications show a logo for each team (switcher, settings, invitations). Today each one stores and serves logos itself and keeps them in step with Pilo.

There are two ways to give it:

- **An address only.** The application hosts the image and Pilo keeps its URL.
- **An upload.** Pilo stores and serves the image, as Clerk or Polar do. This is the convenient one for a developer.

An upload needs a place for the bytes:

- **An object storage bucket** is a new infrastructure service (`CLAUDE.md` rule 10). It is one more requirement on every self-hosted instance (endpoint, credentials, bucket, public address). The code must also handle an instance without one, and files left behind when the database and the bucket disagree.
- **PostgreSQL** is already there. A logo is small, and there is one per organization at most.

## Decision

### 1. One field, two sources

- Organizations gain `logoUrl` (nullable). It is returned wherever the organization is:
  - a person's organizations;
  - the directory;
  - the admin API;
  - the console.
- It is filled in one of two ways:
  - **Uploaded:** Pilo stores the image (§ 2) and sets `logoUrl` to the public address that serves it (§ 3).
  - **By address:** the application sets its own `https` URL (2048 characters at most). Pilo neither fetches nor checks it.
- Setting one replaces the other. Removing the logo sets `logoUrl` to null and deletes a stored image.

### 2. Uploads

- **Format:**
  - PNG, JPEG or WebP, recognized by their first bytes. The declared content type and any name are ignored.
  - Everything else is refused with `422 LOGO_FORMAT_UNSUPPORTED`, SVG above all, since it can carry script.
- **Size:** 256 KB at most (`413 LOGO_TOO_LARGE`). The body is the raw image (`Content-Type: image/png`, `image/jpeg` or `image/webp`).
- **Metadata stripped:** the bytes are not re-encoded. Pilo adds no native image library to the image. The metadata a photo carries is removed at upload, at the container level:
  - JPEG: APP1 (EXIF, XMP) and comment segments;
  - PNG: `eXIf`, `tEXt`, `zTXt` and `iTXt` chunks;
  - WebP: `EXIF` and `XMP ` chunks.

  An image that cannot be parsed that far is refused.
- **No resizing:** the application displays the logo at the size it wants.
- **Storage:** an application-owned table, `organization_logos`, one row per organization, with row level security forced as for every table. It holds:
  - the bytes;
  - the detected type;
  - the SHA-256 digest;
  - a random public id `olg_…`.

  A new upload replaces the row and its public id.
- **Storage port:** the code uses a port. The PostgreSQL adapter is the only one. Should larger files ever be needed, a bucket adapter would come with its own ADR, without changing the API.

### 3. Serving

- `GET /v1/organization-logos/{logoId}` is a **public** route: an `<img>` sends no credential. Like the provider webhooks, it names no application. The row is found through a read-only "presented" policy on `app.organization_logo_id`, as for `api_keys_presented` and `billing_provider_configurations_presented`.
- The public id is random (200 bits). It is not listed anywhere but in `logoUrl`, and changes at each upload. An unknown id, a removed logo and a deleted organization's logo all answer the same `404`.
- Response headers:
  - `Content-Type` is the detected type;
  - `X-Content-Type-Options: nosniff`;
  - `Content-Security-Policy: default-src 'none'; sandbox`;
  - `Cross-Origin-Resource-Policy: cross-origin`;
  - `Cache-Control: public, max-age=31536000, immutable`, since an address never changes content;
  - `ETag` is the digest.
- The route answers on every host the API serves, not on `CONSOLE_HOST` only.

### 4. Who changes it

- **Runtime API**, with the person's session and `organization.update` in that organization:
  - `PUT /v1/organizations/{organizationId}/logo` uploads;
  - `DELETE` removes;
  - `PATCH /v1/organizations/{organizationId}` takes `logoUrl` for an address.

  The application's backend relays the browser's upload: Pilo has no key a browser may hold.
- **Admin API**, scope `admin.identity.write`: `PUT`/`DELETE /v1/admin/organizations/{organizationId}/logo`.
- Each change is written to the organization's activity (ADR-021). No outbound event is sent: a logo grants nothing.

## Amendment at implementation (#477)

Four points of the decision above changed when it was built:

- **`logoUrl` of an uploaded image is a path** (`/v1/organization-logos/olg_…`), not an absolute address. Pilo has no configured public address of its own and never depends on a fixed hostname (ADR-015): the client resolves the path against the API's base URL, as the SDKs document.
- **An image too large answers `413 PAYLOAD_TOO_LARGE`**, not `LOGO_TOO_LARGE`. The body parser refuses a larger body before reading it, with the code every other too-large body answers; Pilo's own check answers the same.
- **The admin routes require `admin.organizations.write`**, not `admin.identity.write`: every admin route of an organization belongs to the organizations area.
- **No activity entry** is written for a logo, as for a rename, which writes none either. ADR-021's activity keeps to members, roles and ownership.

## Consequences

- **Self-hosted instances:** the logo works on every one of them without configuration, and the operator's contract (`docs/DEPLOY.md`) is unchanged.
- **Database size:** logos weigh on the database and its backups. At 256 KB at most per organization, 10,000 organizations with a logo stay under 2.5 GB, and typically far less.
- **Deletion:** deleting an application deletes its logos with its rows, so nothing is left behind elsewhere.
- **Purge:** the purge planner ignores the select-only presented policy, as it does for the other presented tables.
- **Isolation test:** it lists `organization_logos` among the tables readable across applications by presented id (`ACROSS_APPLICATIONS`).
- **Not addressed:** image dimensions are not checked, and the image is not re-encoded. A malformed image that passes the format checks is served as is, with the headers of § 3, to be decoded by the browser's image decoder.
