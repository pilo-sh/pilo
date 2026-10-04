import { generateId } from '@pilo-platform/ids';
import type { RateLimiter, RateLimitRule } from '@pilo-platform/rate-limit';
import { ContactMessage, type ContactTopic, normalizeEmail } from '../domain/contact-message.js';
import type { Clock, ContactMessageRepository } from './ports.js';

// Public endpoint (docs/platform-needs.md): limited per visitor IP and per address.
// Initial values, to be tuned with real traffic.
export const CONTACT_RATE_LIMITS = {
  perIp: { name: 'contact.send.ip', limit: 5, windowSeconds: 3600 },
  perEmail: { name: 'contact.send.email', limit: 3, windowSeconds: 3600 },
} satisfies Record<string, RateLimitRule>;

export interface SendContactMessageInput {
  name: string;
  email: string;
  topic: ContactTopic;
  message: string;
  clientIp: string;
}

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
      id: generateId('ctm'),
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
