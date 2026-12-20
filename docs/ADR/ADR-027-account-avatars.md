# ADR-027 — Account avatars, stored like organization logos

## Status

Accepted with Issue #483. Applies ADR-026 (organization logos) to a person's photo. What this ADR does not say is ADR-026's.

## Context

An account has an `avatarUrl`. It is returned on the account, among an organization's members and in the directory. It is only an address:

- the application sets its own with `PATCH /v1/me`;
- a Google or GitHub sign-in fills the provider's photo (`lh3.googleusercontent.com`, `avatars.githubusercontent.com`). Better Auth writes it when the account is created and never overwrites it at a later sign-in, since Pilo does not turn `overrideUserInfoOnSignIn` on. Microsoft's photo is turned off, because it would be stored inline as a data URL.

A person cannot upload a photo, so every application stores and serves avatars itself. A photo is personal data, more so than a logo: a phone's photo often carries its GPS position in its EXIF metadata.

## Decision

### 1. Uploads, as for logos

- `PUT /v1/me/avatar` with the person's session (`users.act`) uploads the image itself as the body. `DELETE /v1/me/avatar` removes the photo, whatever its source. `PATCH /v1/me` with `avatarUrl` (an address, or null) deletes a stored photo too.
- The rules are ADR-026 § 2's:
  - PNG, JPEG or WebP, recognized by their bytes, never SVG (`422 LOGO_FORMAT_UNSUPPORTED` becomes the shared `IMAGE_FORMAT_UNSUPPORTED`, see § 4);
  - 256 KB at most (`413 PAYLOAD_TOO_LARGE`);
  - metadata stripped at the container level, EXIF included, and the image neither re-encoded nor resized.
- Storage: an application-owned table, `account_avatars`, one row per account, with forced row level security. It holds the bytes, the detected type, the SHA-256 digest and a random public id `avt_…`. A new upload replaces the row and its id.
- The row references the account with `on delete cascade`: deleting an account, by the person or by an admin, deletes its photo in the same statement.

### 2. Serving

- `GET /v1/account-avatars/{avatarId}` is public and served exactly like a logo (ADR-026 § 3):
  - a read-only presented policy on `app.account_avatar_id`;
  - an unknown id, a replaced photo and a deleted account's photo all answer the same `404`;
  - the same headers (`nosniff`, a sandboxing CSP, CORP `cross-origin`, an immutable cache, the digest as ETag).
- An uploaded photo's `avatarUrl` is a path relative to the API (`/v1/account-avatars/avt_…`), as for logos.

### 3. Photos from sign-in providers stay addresses

Pilo never copies a provider's photo: copying it would mean fetching an address from Pilo's network, a request forgery surface Pilo keeps closed. An upload replaces the provider's address, and a later sign-in does not bring it back (§ Context).

### 4. Shared reader, shared code

- The image reader moves from the organizations domain to a shared package, `libs/shared/images`. Both domains use it, and neither depends on the other.
- Its error is now generic: `IMAGE_FORMAT_UNSUPPORTED`. The organizations routes keep answering `LOGO_FORMAT_UNSUPPORTED`, which v0.9.0 already published.

### 5. Moderation

`DELETE /v1/admin/accounts/{accountId}/avatar` (`admin.identity.write`) removes a person's photo, whatever its source, for example an offensive one. The admin cannot upload a photo for someone: a face is the person's to choose.

## Amendment at implementation (#483)

- The person's routes are under `/v1/me`, as every route of the signed-in person: `PUT` / `DELETE /v1/me/avatar`. The issue and the first text said `/v1/account`.
- The table schemas name the three stored types themselves (`STORED_LOGO_CONTENT_TYPES`, `STORED_AVATAR_CONTENT_TYPES`), not `@pilo/images`: drizzle-kit reads the schemas without the workspace packages. The check constraints hold them, and `@pilo/images` keeps the list the code reads.

## Consequences

- The person's photo works on every instance without configuration, as logos do.
- Database size: 256 KB at most per account. 100,000 accounts with a photo stay under 25 GB, and typically far less, since an avatar is usually a few tens of KB.
- The isolation test lists `account_avatars` among the tables readable across applications by presented id. The purge removes the photos with the application's accounts.
- No outbound event and no activity entry, as for logos.
- Not addressed, as for logos: dimensions are not checked, and nothing is resized.
