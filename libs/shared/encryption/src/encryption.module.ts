import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AesGcmSecretCipher } from './aes-gcm-secret-cipher.js';
import { SECRET_CIPHER } from './encryption.constants.js';

@Global()
@Module({})
export class EncryptionModule {
  static forRoot(key: Buffer): DynamicModule {
    return {
      module: EncryptionModule,
      providers: [{ provide: SECRET_CIPHER, useValue: new AesGcmSecretCipher(key) }],
      exports: [SECRET_CIPHER],
    };
  }
}
