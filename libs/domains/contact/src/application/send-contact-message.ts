import { generateId } from '@pilo-platform/ids';
import type { RateLimiter } from '@pilo-platform/rate-limit';
import { ContactMessage, normalizeEmail } from '../domain/contact-message.js';
import { CONTACT_MESSAGE_ID_PREFIX } from '../domain/contact.constants.js';
import { CONTACT_RATE_LIMITS } from './contact.constants.js';
import type { Clock, ContactMessageRepository, SendContactMessageInput } from './contact.types.js';

// Stores the message for the team. Delivering it to the team (email, chat…) is not decided yet
// (issue #3): stored messages are the source of truth a future notifier will read.
export class SendContactMessage {
  constructor(
    private readonly messages: ContactMessageRepository,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: SendContactMessageInput): Promise<ContactMessage> {
    const email = normalizeEmail(input.email);
    await this.rateLimiter.consume(CONTACT_RATE_LIMITS.perIp, input.clientIp);
    await this.rateLimiter.consume(CONTACT_RATE_LIMITS.perEmail, email);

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
