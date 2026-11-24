<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { CreatedApiKey } from '~/console.types';

// The key just created, shown once: the admin copies it, says they stored it, then leaves. It does
// not close otherwise (no Escape, no click outside): the secret is never shown again. The secret
// stays in this component's props only, never logged, stored or put in a URL.
defineProps<{ apiKey: CreatedApiKey }>();
const emit = defineEmits<{ done: [] }>();
const { t } = useI18n();

const stored = ref(false);
const copied = ref(false);
const failed = ref(false);

async function copy(secret: string) {
  failed.value = false;
  try {
    await navigator.clipboard.writeText(secret);
    copied.value = true;
  } catch {
    failed.value = true;
  }
}
</script>

<template>
  <Dialog :open="true">
    <DialogContent
      :show-close-button="false"
      class="max-w-130 gap-4 rounded-panel p-4.5"
      @escape-key-down.prevent
      @pointer-down-outside.prevent
      @interact-outside.prevent
    >
      <div class="flex flex-col gap-1">
        <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
          {{ t('apiKeyCreated.title') }}
        </DialogTitle>
        <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('apiKeyCreated.lead', { name: apiKey.name }) }}
        </DialogDescription>
      </div>

      <div class="flex items-center gap-2 rounded-control bg-muted py-1.5 pr-1.5 pl-3">
        <code class="min-w-0 flex-1 font-mono text-[12.5px] leading-[1.45] break-all select-all">
          {{ apiKey.secret }}
        </code>
        <Button type="button" size="sm" variant="outline" @click="copy(apiKey.secret)">
          {{ copied ? t('apiKeyCreated.copied') : t('apiKeyCreated.copy') }}
        </Button>
      </div>
      <p v-if="failed" role="alert" class="text-xs leading-[1.45] text-destructive">
        {{ t('apiKeyCreated.copyFailed') }}
      </p>

      <p
        class="rounded-control bg-warning-soft px-3 py-2.5 text-xs leading-[1.45] text-warning-foreground"
      >
        {{ t('apiKeyCreated.warning') }}
      </p>

      <label class="flex cursor-pointer items-center gap-2.5 text-[13px]">
        <Checkbox v-model="stored" />{{ t('apiKeyCreated.stored') }}
      </label>

      <div class="flex justify-end">
        <Button type="button" :disabled="!stored" @click="emit('done')">
          {{ t('apiKeyCreated.done') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
