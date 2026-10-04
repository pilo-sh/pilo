import type { IdentitySettings } from '../domain/identity-settings.js';
import type { AccessLevel } from '../domain/identity.types.js';
import type { Clock, IdentitySettingsRepository } from './identity.types.js';

export class UpdateIdentitySettings {
  constructor(
    private readonly settings: IdentitySettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { signUpAccess: AccessLevel }): Promise<IdentitySettings> {
    const settings = await this.settings.get();
    settings.changeSignUpAccess(input.signUpAccess, this.clock());
    await this.settings.save(settings);
    return settings;
  }
}
