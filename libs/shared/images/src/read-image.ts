import { ImageFormatUnsupportedError, ImageTooLargeError } from './errors.js';
import {
  IMAGE_MAX_BYTES,
  JPEG_DROPPED_MARKERS,
  PNG_DROPPED_CHUNKS,
  PNG_SIGNATURE,
  WEBP_DROPPED_CHUNKS,
  WEBP_METADATA_FLAGS,
} from './images.constants.js';
import type { Image } from './images.types.js';

// The uploaded image, as the raw body parser read it for an image content type. Any other body
// reads as no bytes, which readImage refuses as an unsupported format.
export function imageBytesOf(body: unknown): Buffer {
  return Buffer.isBuffer(body) ? body : Buffer.alloc(0);
}

// Reads an uploaded image (ADR-026 § 2, ADR-027): a PNG, JPEG or WebP image recognized by its bytes, never
// by a declared type or a name, its photo metadata (EXIF, XMP, text) removed. The image itself is
// neither decoded nor re-encoded: what is not one of these containers, or cannot be walked to its
// end, is refused.
export function readImage(bytes: Buffer): Image {
  if (bytes.length > IMAGE_MAX_BYTES) {
    throw new ImageTooLargeError(IMAGE_MAX_BYTES);
  }
  if (startsWith(bytes, PNG_SIGNATURE)) {
    return { contentType: 'image/png', bytes: withoutPngMetadata(bytes) };
  }
  if (bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return { contentType: 'image/jpeg', bytes: withoutJpegMetadata(bytes) };
  }
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { contentType: 'image/webp', bytes: withoutWebpMetadata(bytes) };
  }
  throw new ImageFormatUnsupportedError();
}

function startsWith(bytes: Buffer, prefix: readonly number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Buffer, offset: number, length: number): string {
  return offset + length <= bytes.length
    ? bytes.subarray(offset, offset + length).toString('latin1')
    : '';
}

function refuseUnless(condition: boolean): void {
  if (!condition) {
    throw new ImageFormatUnsupportedError();
  }
}

// Chunks: length (4, big endian), type (4), data, CRC (4); IHDR first, IEND last.
function withoutPngMetadata(bytes: Buffer): Buffer {
  const kept: Buffer[] = [bytes.subarray(0, PNG_SIGNATURE.length)];
  let offset: number = PNG_SIGNATURE.length;
  let first = true;
  let ended = false;
  while (offset < bytes.length && !ended) {
    refuseUnless(offset + 12 <= bytes.length);
    const length = bytes.readUInt32BE(offset);
    const type = ascii(bytes, offset + 4, 4);
    const end = offset + 12 + length;
    refuseUnless(end <= bytes.length && (!first || type === 'IHDR'));
    if (!(PNG_DROPPED_CHUNKS as readonly string[]).includes(type)) {
      kept.push(bytes.subarray(offset, end));
    }
    ended = type === 'IEND';
    first = false;
    offset = end;
  }
  refuseUnless(ended);
  return Buffer.concat(kept);
}

// Segments: marker (FF xx), then a big-endian length counting itself, until the start of scan,
// after which the entropy-coded data and the end of image are kept as they are.
function withoutJpegMetadata(bytes: Buffer): Buffer {
  const kept: Buffer[] = [bytes.subarray(0, 2)];
  let offset = 2;
  for (;;) {
    refuseUnless(offset + 4 <= bytes.length && bytes[offset] === 0xff);
    const marker = bytes[offset + 1] ?? 0;
    const end = offset + 2 + bytes.readUInt16BE(offset + 2);
    refuseUnless(end <= bytes.length && end > offset + 2);
    if (marker === 0xda) {
      kept.push(bytes.subarray(offset));
      return Buffer.concat(kept);
    }
    if (!(JPEG_DROPPED_MARKERS as readonly number[]).includes(marker)) {
      kept.push(bytes.subarray(offset, end));
    }
    offset = end;
  }
}

// RIFF container: "RIFF", size (4, little endian), "WEBP", then chunks of a four-character code,
// a size (4, little endian) and data padded to an even length.
function withoutWebpMetadata(bytes: Buffer): Buffer {
  refuseUnless(bytes.readUInt32LE(4) + 8 === bytes.length);
  const kept: Buffer[] = [];
  let offset = 12;
  while (offset < bytes.length) {
    refuseUnless(offset + 8 <= bytes.length);
    const code = ascii(bytes, offset, 4);
    const size = bytes.readUInt32LE(offset + 4);
    const end = offset + 8 + size + (size % 2);
    refuseUnless(end <= bytes.length);
    if (!(WEBP_DROPPED_CHUNKS as readonly string[]).includes(code)) {
      const chunk = Buffer.from(bytes.subarray(offset, end));
      if (code === 'VP8X' && size > 0) {
        chunk[8] = (chunk[8] ?? 0) & ~WEBP_METADATA_FLAGS;
      }
      kept.push(chunk);
    }
    offset = end;
  }
  refuseUnless(kept.length > 0);
  const body = Buffer.concat(kept);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}
