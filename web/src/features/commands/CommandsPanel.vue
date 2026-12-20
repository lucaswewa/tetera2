<script setup lang="ts">
// The commands the page sent, and each state they went through: sent, acknowledged with the
// version they made, applied once the page has that version. A development page's panel (T2.2).
import { useI18n } from 'vue-i18n'
import type { CommandName, CommandStatus } from '../../api'

type Step = CommandStatus & { readonly at: number }

defineProps<{
  commands: readonly {
    readonly key: string
    readonly name: CommandName
    readonly steps: readonly Step[]
  }[]
  disabled: boolean
}>()

const emit = defineEmits<{ add: [] }>()

const { t } = useI18n()

function describe(step: Step) {
  switch (step.state) {
    case 'sent':
      return step.attempt === 1
        ? t('commands.step.sent')
        : t('commands.step.resent', { attempt: step.attempt })
    case 'acknowledged':
      return t('commands.step.acknowledged', { version: step.version })
    case 'applied':
      return t('commands.step.applied')
    case 'refused':
      return t('commands.step.refused')
    case 'lost':
      return t('commands.step.lost')
  }
  // Each state has its case above.
  return ''
}

/** Why it was sent again, refused or lost. */
function reason(step: Step) {
  return 'reason' in step ? step.reason : undefined
}
</script>

<template>
  <section class="commands" aria-labelledby="commands-heading">
    <h2 id="commands-heading" class="commands__heading">{{ t('commands.heading') }}</h2>
    <button
      type="button"
      class="commands__add"
      data-testid="add-marker"
      :disabled="disabled"
      @click="emit('add')"
    >
      {{ t('commands.add') }}
    </button>
    <p v-if="commands.length === 0" class="commands__none">{{ t('commands.none') }}</p>
    <ol v-else class="commands__list">
      <li
        v-for="command in commands"
        :key="command.key"
        class="commands__command"
        data-testid="command"
        :data-state="command.steps.at(-1)?.state"
      >
        <span class="commands__name">{{ command.name }}</span>
        <span class="commands__key">{{ command.key.slice(0, 8) }}</span>
        <ol class="commands__steps">
          <li v-for="(step, i) in command.steps" :key="i" :data-step="step.state">
            {{ describe(step) }}
            <span class="commands__at"
              >{{ t('commands.at', { ms: step.at })
              }}<template v-if="reason(step)">: {{ reason(step) }}</template></span
            >
          </li>
        </ol>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.commands {
  padding: var(--t2-space-4);
}

.commands__heading {
  margin: 0 0 var(--t2-space-3);
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--t2-text-muted);
}

.commands__add {
  margin-bottom: var(--t2-space-3);
  padding: var(--t2-space-1) var(--t2-space-3);
  border: 1px solid var(--t2-border);
  border-radius: 4px;
  background: var(--t2-surface);
  color: var(--t2-text);
  font: inherit;
  cursor: pointer;
}

.commands__add:disabled {
  color: var(--t2-text-muted);
  cursor: default;
}

.commands__none {
  margin: 0;
  color: var(--t2-text-muted);
}

.commands__list {
  display: grid;
  gap: var(--t2-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.commands__name {
  font-weight: 500;
}

.commands__key {
  margin-left: var(--t2-space-2);
  color: var(--t2-text-muted);
  font-family: ui-monospace, monospace;
}

.commands__steps {
  display: flex;
  flex-wrap: wrap;
  gap: var(--t2-space-1) var(--t2-space-3);
  margin: var(--t2-space-1) 0 0;
  padding: 0;
  list-style: none;
}

.commands__at {
  color: var(--t2-text-muted);
}
</style>
