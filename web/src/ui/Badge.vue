<script setup lang="ts">
// A short status, coloured by its tone, with its detail on hover when there is one.
import Tooltip from './Tooltip.vue'

defineProps<{
  tone: 'neutral' | 'good' | 'warn' | 'bad'
  detail?: string
}>()
</script>

<template>
  <Tooltip v-if="detail !== undefined" :text="detail">
    <span class="badge" :class="`badge--${tone}`" tabindex="0"><slot /></span>
  </Tooltip>
  <span v-else class="badge" :class="`badge--${tone}`"><slot /></span>
</template>

<style scoped>
.badge {
  display: inline-block;
  padding: 1px var(--t2-space-2);
  border-radius: 999px;
  border: 1px solid currentcolor;
  font-size: 12px;
  overflow-wrap: anywhere;
}

.badge--neutral {
  color: var(--t2-text-muted);
}

.badge--good {
  color: var(--t2-good);
}

.badge--warn {
  color: var(--t2-warn);
}

.badge--bad {
  color: var(--t2-bad);
}
</style>
