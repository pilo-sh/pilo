import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { ContactMessage, normalizeEmail } from '../domain/contact-message.js';
import { CONTACT_MESSAGE_ID_PREFIX } from '../domain/contact.constants.js';
import { ContactTopicNotAllowedError } from '../domain/errors.js';
import { CONTACT_RATE_LIMITS } from './contact.constants.js';
import type {
  Clock,
  ContactMessageRepository,
  ContactTopicRepository,
  SendContactMessageInput,
} from './contact.types.js';

// Stores the message for the team. Delivering it to the team by email comes with the
// instance email settings (issue #14).
export class SendContactMessage {
  constructor(
    private readonly messages: ContactMessageRepository,
    private readonly topics: ContactTopicRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SendContactMessageInput): Promise<ContactMessage> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(CONTACT_RATE_LIMITS.perIp, input.clientIp);
    await this.rateLimiter.consume(CONTACT_RATE_LIMITS.perEmail, email);
    if (!(await this.topics.exists(input.topic))) {
      throw new ContactTopicNotAllowedError(input.topic);
    }

    const message = ContactMessage.send({
      id: generateId(CONTACT_MESSAGE_ID_PREFIX),
      name: input.name,
      email,
      topic: input.topic,
      message: input.message,
      now: this.clock(),
    });
    await this.messages.insert(message);
    return message;
  }
}
