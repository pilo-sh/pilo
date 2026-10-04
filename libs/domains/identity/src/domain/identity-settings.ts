import { DEFAULT_SIGN_UP_ACCESS } from './identity.constants.js';
import type { AccessLevel, IdentitySettingsState } from './identity.types.js';

// Identity settings of the instance, managed through the admin API. By default new accounts
// may use the product; an instance launching with a waitlist sets `WAITLIST`.
export class IdentitySettings {
  private constructor(private state: IdentitySettingsState) {}

  static initial(): IdentitySettings {
    return new IdentitySettings({ signUpAccess: DEFAULT_SIGN_UP_ACCESS, updatedAt: null });
  }

  static restore(state: IdentitySettingsState): IdentitySettings {
    return new IdentitySettings({ ...state });
  }

  changeSignUpAccess(access: AccessLevel, now: Date): void {
    this.state = { signUpAccess: access, updatedAt: now };
  }

  get signUpAccess(): AccessLevel {
    return this.state.signUpAccess;
  }

  toState(): IdentitySettingsState {
    return { ...this.state };
  }
}
