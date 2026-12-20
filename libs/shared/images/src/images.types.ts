import type { IMAGE_CONTENT_TYPES } from './images.constants.js';

export type ImageContentType = (typeof IMAGE_CONTENT_TYPES)[number];

// An uploaded image, as Pilo keeps it: its detected type and its bytes without metadata.
export interface Image {
  contentType: ImageContentType;
  bytes: Buffer;
}
