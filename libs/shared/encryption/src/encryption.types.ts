// Encrypts secrets configured at runtime (email credentials…) before they are stored
// (docs/SECURITY.md → Secrets configured at runtime).
export interface SecretCipher {
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): string;
}
