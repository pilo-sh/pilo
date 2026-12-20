// Uploaded images (ADR-026 § 2, ADR-027): PNG, JPEG or WebP, recognized by their bytes.
export const IMAGE_MAX_BYTES = 262_144;
export const IMAGE_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

// What an image keeps of its container: everything but the metadata a photo carries.
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
export const PNG_DROPPED_CHUNKS = ['eXIf', 'tEXt', 'zTXt', 'iTXt'] as const;
export const JPEG_DROPPED_MARKERS = [0xe1, 0xfe] as const;
export const WEBP_DROPPED_CHUNKS = ['EXIF', 'XMP '] as const;
// VP8X flags announcing the dropped chunks, cleared with them.
export const WEBP_METADATA_FLAGS = 0x0c;

// How an uploaded image is served (ADR-026 § 3): never sniffed, never run, embeddable anywhere,
// cached for good since an address never changes content.
export const IMAGE_RESPONSE_HEADERS = {
  contentTypeOptions: 'nosniff',
  contentSecurityPolicy: "default-src 'none'; sandbox",
  crossOriginResourcePolicy: 'cross-origin',
  cacheControl: 'public, max-age=31536000, immutable',
} as const;
