import { COPIED_RESET_MS } from '~/console.constants';

// Copies a text, and says so for a moment: `copied` shows « Copied » on the button.
export function useClipboard() {
  const copied = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied.value = true;
      clearTimeout(timer);
      timer = setTimeout(() => (copied.value = false), COPIED_RESET_MS);
    } catch {
      copied.value = false;
    }
  }

  onScopeDispose(() => clearTimeout(timer));
  return { copied, copy };
}
