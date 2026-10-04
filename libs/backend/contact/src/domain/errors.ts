export class ContactMessageInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContactMessageInvalidError';
  }
}
