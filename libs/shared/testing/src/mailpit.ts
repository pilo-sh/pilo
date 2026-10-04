import { GenericContainer, Wait } from 'testcontainers';
import {
  MAILPIT_HTTP_PORT,
  MAILPIT_IMAGE,
  MAILPIT_POLL_INTERVAL_MS,
  MAILPIT_SMTP_PORT,
  MAILPIT_WAIT_TIMEOUT_MS,
} from './testing.constants.js';
import type { ReceivedEmail, StartedTestMailpit, TestMailpit } from './testing.types.js';

// Real SMTP server for integration tests: emails are actually sent, then read back.
export async function startTestMailpit(): Promise<StartedTestMailpit> {
  const container = await new GenericContainer(MAILPIT_IMAGE)
    .withExposedPorts(MAILPIT_SMTP_PORT, MAILPIT_HTTP_PORT)
    .withWaitStrategy(Wait.forHttp('/livez', MAILPIT_HTTP_PORT))
    .start();
  return {
    smtpHost: container.getHost(),
    smtpPort: container.getMappedPort(MAILPIT_SMTP_PORT),
    apiUrl: `http://${container.getHost()}:${container.getMappedPort(MAILPIT_HTTP_PORT)}`,
    stop: async () => {
      await container.stop();
    },
  };
}

export async function receivedEmails(mailpit: TestMailpit): Promise<ReceivedEmail[]> {
  const response = await fetch(`${mailpit.apiUrl}/api/v1/messages`);
  const body = (await response.json()) as { messages: ReceivedEmail[] };
  return body.messages;
}

export async function receivedEmailText(mailpit: TestMailpit, id: string): Promise<string> {
  const response = await fetch(`${mailpit.apiUrl}/api/v1/message/${id}`);
  const body = (await response.json()) as { Text: string; HTML: string };
  return `${body.Text}\n${body.HTML}`;
}

export async function clearReceivedEmails(mailpit: TestMailpit): Promise<void> {
  await fetch(`${mailpit.apiUrl}/api/v1/messages`, { method: 'DELETE' });
}

// Polls until `count` emails were received (delivery is asynchronous through the worker).
export async function waitForEmails(mailpit: TestMailpit, count: number): Promise<ReceivedEmail[]> {
  const deadline = Date.now() + MAILPIT_WAIT_TIMEOUT_MS;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- polling
    const emails = await receivedEmails(mailpit);
    if (emails.length >= count) {
      return emails;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Expected ${count} email(s) within ${MAILPIT_WAIT_TIMEOUT_MS} ms, received ${emails.length}: ${emails.map((email) => email.Subject).join(', ')}`,
      );
    }
    // oxlint-disable-next-line no-await-in-loop -- polling
    await new Promise((resolve) => setTimeout(resolve, MAILPIT_POLL_INTERVAL_MS));
  }
}
