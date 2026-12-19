<script setup lang="ts">
// A tooltip, on Reka UI: the one layer that imports it (ADR-0005).
import {
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui'

defineProps<{ text: string }>()
</script>

<template>
  <TooltipProvider :delay-duration="300">
    <TooltipRoot>
      <TooltipTrigger as-child>
        <slot />
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent class="tooltip" :side-offset="4">{{ text }}</TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>

<style>
.tooltip {
  max-width: 360px;
  padding: var(--t2-space-1) var(--t2-space-2);
  border: 1px solid var(--t2-border);
  border-radius: var(--t2-radius);
  color: var(--t2-text);
  background: var(--t2-surface);
  font-size: 12px;
}
</style>
