// Nest injection token of the SecretCipher.
export const SECRET_CIPHER = Symbol('SECRET_CIPHER');

export const CIPHER_ALGORITHM = 'aes-256-gcm';
export const CIPHER_KEY_LENGTH = 32;
export const CIPHER_IV_LENGTH = 12;
export const CIPHER_TAG_LENGTH = 16;

// Stored format: `enc:v1:<iv>:<tag>:<ciphertext>` (base64url). The version allows a future
// algorithm or key rotation without ambiguity.
export const CIPHERTEXT_PREFIX = 'enc';
export const CIPHERTEXT_VERSION = 'v1';
export const CIPHERTEXT_SEPARATOR = ':';
