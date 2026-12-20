import { describe, expect, it } from 'vitest';
import { ImageFormatUnsupportedError, ImageTooLargeError } from './errors.js';
import { IMAGE_MAX_BYTES, PNG_SIGNATURE } from './images.constants.js';
import { imageBytesOf, readImage } from './read-image.js';

function pngChunk(type: string, data: Buffer = Buffer.alloc(0)): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  // The CRC is not checked: four bytes stand for it.
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
}

function png(...chunks: Buffer[]): Buffer {
  return Buffer.concat([Buffer.from(PNG_SIGNATURE), ...chunks]);
}

function jpegSegment(marker: number, data: Buffer): Buffer {
  const header = Buffer.from([0xff, marker, 0, 0]);
  header.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([header, data]);
}

function webpChunk(code: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(code, 0, 'latin1');
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data, Buffer.alloc(data.length % 2)]);
}

function webp(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

const ihdr = pngChunk('IHDR', Buffer.alloc(13, 1));
const idat = pngChunk('IDAT', Buffer.from('pixels'));
const iend = pngChunk('IEND');

describe('readImage (ADR-026)', () => {
  it('keeps a PNG without its text and EXIF chunks', () => {
    const image = readImage(
      png(
        ihdr,
        pngChunk('tEXt', Buffer.from('Author\0Ada')),
        pngChunk('eXIf', Buffer.from('gps')),
        idat,
        iend,
      ),
    );
    expect(image).toEqual({ contentType: 'image/png', bytes: png(ihdr, idat, iend) });
  });

  it('keeps a JPEG without its EXIF segment and comments, scan data untouched', () => {
    const app0 = jpegSegment(0xe0, Buffer.from('JFIF\0'));
    const scan = Buffer.concat([
      jpegSegment(0xda, Buffer.from('sos')),
      Buffer.from([1, 2, 0xff, 0xd9]),
    ]);
    const image = readImage(
      Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        app0,
        jpegSegment(0xe1, Buffer.from('Exif\0\0gps')),
        jpegSegment(0xfe, Buffer.from('comment')),
        scan,
      ]),
    );
    expect(image).toEqual({
      contentType: 'image/jpeg',
      bytes: Buffer.concat([Buffer.from([0xff, 0xd8]), app0, scan]),
    });
  });

  it('keeps a WebP without its EXIF and XMP chunks, their flags cleared', () => {
    const flags = Buffer.alloc(10);
    flags[0] = 0x0c | 0x10;
    const vp8 = webpChunk('VP8 ', Buffer.from('frame'));
    const image = readImage(
      webp(
        webpChunk('VP8X', flags),
        vp8,
        webpChunk('EXIF', Buffer.from('gps')),
        webpChunk('XMP ', Buffer.from('x')),
      ),
    );
    const cleared = Buffer.from(flags);
    cleared[0] = 0x10;
    expect(image).toEqual({
      contentType: 'image/webp',
      bytes: webp(webpChunk('VP8X', cleared), vp8),
    });
  });

  it('refuses SVG, other formats and containers it cannot walk to their end', () => {
    for (const bytes of [
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('GIF89a'),
      png(ihdr, idat),
      png(idat, ihdr, iend),
      png(ihdr, Buffer.from([0, 0, 0, 99, 0x49, 0x44, 0x41, 0x54])),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]),
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x40, 1]),
      Buffer.concat([webp(webpChunk('VP8 ', Buffer.from('frame'))), Buffer.from('extra')]),
      Buffer.alloc(0),
    ]) {
      expect(() => readImage(bytes)).toThrow(ImageFormatUnsupportedError);
    }
  });

  it('refuses an image over the size limit', () => {
    const large = png(ihdr, pngChunk('IDAT', Buffer.alloc(IMAGE_MAX_BYTES)), iend);
    expect(() => readImage(large)).toThrow(ImageTooLargeError);
  });

  it('reads a body that is not raw bytes as none', () => {
    expect(imageBytesOf({ name: 'x' })).toEqual(Buffer.alloc(0));
    expect(() => readImage(imageBytesOf(undefined))).toThrow(ImageFormatUnsupportedError);
  });
});
