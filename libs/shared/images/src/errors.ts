export class ImageFormatUnsupportedError extends Error {
  constructor() {
    super('The image must be a PNG, JPEG or WebP file');
    this.name = 'ImageFormatUnsupportedError';
  }
}

export class ImageTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`The image must weigh ${maxBytes} bytes at most`);
    this.name = 'ImageTooLargeError';
  }
}
