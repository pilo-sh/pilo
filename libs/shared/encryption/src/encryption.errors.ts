export class SecretDecryptionError extends Error {
  constructor() {
    // Never includes the ciphertext or the key.
    super('Secret could not be decrypted');
    this.name = 'SecretDecryptionError';
  }
}
