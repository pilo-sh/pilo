// The place a page was asked after is not one of this list: a cursor made up, or taken from a
// list ordered differently. The API answers it as any other invalid cursor.
export class InvalidPageKeyError extends Error {
  constructor() {
    super('Not a place in this list');
    this.name = 'InvalidPageKeyError';
  }
}
