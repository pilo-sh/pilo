import { createHash } from 'node:crypto';
import { encodeRandom } from '@pilo/ids';
import { readImage } from '@pilo/images';
import type { Account } from '../domain/account.js';
import { AccountAvatarNotFoundError } from '../domain/errors.js';
import {
  ACCOUNT_AVATAR_ID_LENGTH,
  ACCOUNT_AVATAR_ID_PATTERN,
  ACCOUNT_AVATAR_ID_PREFIX,
} from '../domain/identity.constants.js';
import type {
  AccountAvatarStore,
  AccountRepository,
  Clock,
  StoredAvatar,
} from './identity.types.js';

// A person's photo (ADR-027): an uploaded image Pilo stores and serves, an address (the
// application's own, or a sign-in provider's), or none. Shared by the person's and the admin's
// use cases, which decide who may change it.
export class AccountAvatars {
  constructor(
    private readonly avatars: AccountAvatarStore,
    private readonly accounts: AccountRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  // Read, stripped of its metadata (a phone photo's position above all), stored under a new
  // public id: the previous address stops answering.
  async upload(account: Account, bytes: Buffer): Promise<void> {
    const image = readImage(bytes);
    const now = this.clock();
    const avatar: StoredAvatar = {
      id: `${ACCOUNT_AVATAR_ID_PREFIX}_${encodeRandom(ACCOUNT_AVATAR_ID_LENGTH)}`,
      contentType: image.contentType,
      bytes: image.bytes,
      digest: createHash('sha256').update(image.bytes).digest('hex'),
      createdAt: now,
    };
    await this.avatars.replace(account.id, avatar);
    account.useUploadedAvatar(avatar.id, now);
    await this.accounts.saveProfile(account);
  }

  async remove(account: Account): Promise<void> {
    account.removeAvatar(this.clock());
    await this.avatars.remove(account.id);
    await this.accounts.saveProfile(account);
  }

  // The public route: an unknown id, a replaced photo and a deleted account's alike.
  async read(avatarId: string): Promise<StoredAvatar> {
    const avatar = ACCOUNT_AVATAR_ID_PATTERN.test(avatarId)
      ? await this.avatars.findPresented(avatarId)
      : null;
    if (!avatar) {
      throw new AccountAvatarNotFoundError();
    }
    return avatar;
  }
}
