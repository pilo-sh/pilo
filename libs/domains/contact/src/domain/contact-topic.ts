import { TOPIC_CODE_PATTERN } from './contact.constants.js';
import type { ContactTopicState } from './contact.types.js';
import { ContactMessageInvalidError } from './errors.js';

// An entry of the instance's topic whitelist, managed through the admin API. Removing it
// prevents future messages from using it; existing messages keep their topic.
export class ContactTopic {
  private constructor(private readonly state: ContactTopicState) {}

  static define(input: { code: string; now: Date }): ContactTopic {
    if (!TOPIC_CODE_PATTERN.test(input.code)) {
      throw new ContactMessageInvalidError(`Invalid topic code "${input.code}"`);
    }
    return new ContactTopic({ code: input.code, createdAt: input.now });
  }

  static restore(state: ContactTopicState): ContactTopic {
    return new ContactTopic({ ...state });
  }

  get code(): string {
    return this.state.code;
  }

  toState(): ContactTopicState {
    return { ...this.state };
  }
}
