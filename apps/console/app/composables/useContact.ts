import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, ContactSettings, ContactTopic } from '~/console.types';

// The contact form's settings (libs/domains/contact, contact-admin.controller.ts): the topics a
// visitor writes about, and the addresses told of each new message. Read by every role; owners
// and admins change them.
export function useContact() {
  const topics = ref<ContactTopic[]>();
  const settings = ref<ContactSettings>();
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [list, read] = await Promise.all([
      call<{ items: ContactTopic[] }>('GET', ADMIN_API.contactTopics),
      call<ContactSettings>('GET', ADMIN_API.contactSettings),
    ]);
    if (list.ok) {
      topics.value = list.data.items;
    }
    if (read.ok) {
      settings.value = read.data;
    }
  }

  async function addTopic(code: string): Promise<ApiOutcome<ContactTopic>> {
    const answer = await call<ContactTopic>('POST', ADMIN_API.contactTopics, { code });
    if (answer.ok) {
      // In the API's order: by code.
      topics.value = [...(topics.value ?? []), answer.data].toSorted((a, b) =>
        a.code < b.code ? -1 : 1,
      );
    }
    return answer;
  }

  async function removeTopic(code: string): Promise<ApiOutcome<unknown>> {
    const answer = await call('DELETE', `${ADMIN_API.contactTopics}/${encodeURIComponent(code)}`);
    if (answer.ok) {
      topics.value = topics.value?.filter((topic) => topic.code !== code);
    }
    return answer;
  }

  async function saveSettings(
    notificationRecipients: string[],
  ): Promise<ApiOutcome<ContactSettings>> {
    const answer = await call<ContactSettings>('PUT', ADMIN_API.contactSettings, {
      notificationRecipients,
    });
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { topics, settings, refresh, addTopic, removeTopic, saveSettings };
}
