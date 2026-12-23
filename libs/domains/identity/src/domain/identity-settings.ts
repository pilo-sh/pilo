import {
  DEFAULT_SESSION_LIFETIMES,
  DEFAULT_SIGN_UP_ACCESS,
  PASSWORD_RESET_TOKEN_PLACEHOLDER,
  URL_TEMPLATE_MAX_LENGTH,
  URL_TEMPLATE_PROTOCOLS,
} from './identity.constants.js';
import type { IdentitySettingsChanges, IdentitySettingsState } from './identity.types.js';
import { IdentityInvalidError } from './errors.js';
import { assertSessionLifetimes } from './session-lifetime.js';

function assertPasswordResetUrlTemplate(template: string): void {
  const placeholders = template.split(PASSWORD_RESET_TOKEN_PLACEHOLDER).length - 1;
  if (placeholders !== 1 || template.length > URL_TEMPLATE_MAX_LENGTH) {
    throw new IdentityInvalidError(
      `passwordResetUrlTemplate must contain ${PASSWORD_RESET_TOKEN_PLACEHOLDER} exactly once`,
    );
  }
  let url: URL;
  try {
    url = new URL(template.replace(PASSWORD_RESET_TOKEN_PLACEHOLDER, 'token'));
  } catch {
    throw new IdentityInvalidError('passwordResetUrlTemplate must be an absolute URL');
  }
  if (!URL_TEMPLATE_PROTOCOLS.includes(url.protocol)) {
    throw new IdentityInvalidError('passwordResetUrlTemplate must be an http(s) URL');
  }
}

// Identity settings of the instance, managed through the admin API. By default new accounts
// may use the product; an instance launching with a waitlist sets `WAITLIST`. Password reset
// needs the link template of the customer's front.
export class IdentitySettings {
  private constructor(private state: IdentitySettingsState) {}

  static initial(): IdentitySettings {
    return new IdentitySettings({
      signUpAccess: DEFAULT_SIGN_UP_ACCESS,
      passwordResetUrlTemplate: null,
      sessions: { ...DEFAULT_SESSION_LIFETIMES },
      updatedAt: null,
    });
  }

  static restore(state: IdentitySettingsState): IdentitySettings {
    return new IdentitySettings({ ...state, sessions: { ...state.sessions } });
  }

  // An omitted passwordResetUrlTemplate or sessions keeps the current one.
  change(changes: IdentitySettingsChanges, now: Date): void {
    const template =
      changes.passwordResetUrlTemplate === undefined
        ? this.state.passwordResetUrlTemplate
        : changes.passwordResetUrlTemplate;
    if (template !== null) {
      assertPasswordResetUrlTemplate(template);
    }
    const sessions = changes.sessions ?? this.state.sessions;
    assertSessionLifetimes(sessions);
    this.state = {
      signUpAccess: changes.signUpAccess,
      passwordResetUrlTemplate: template,
      sessions: { ...sessions },
      updatedAt: now,
    };
  }

  passwordResetUrlFor(token: string): string | null {
    return (
      this.state.passwordResetUrlTemplate?.replace(
        PASSWORD_RESET_TOKEN_PLACEHOLDER,
        encodeURIComponent(token),
      ) ?? null
    );
  }

  get signUpAccess(): IdentitySettingsState['signUpAccess'] {
    return this.state.signUpAccess;
  }

  get passwordResetEnabled(): boolean {
    return this.state.passwordResetUrlTemplate !== null;
  }

  get sessions(): IdentitySettingsState['sessions'] {
    return { ...this.state.sessions };
  }

  toState(): IdentitySettingsState {
    return { ...this.state, sessions: { ...this.state.sessions } };
  }
}
