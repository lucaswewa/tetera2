<script setup lang="ts">
// The app's frame: its bar, and the route's view below it.
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <div class="shell">
    <header class="shell__bar">
      <span class="shell__name">{{ t('app.title') }}</span>
    </header>
    <main class="shell__main">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-rows: 40px 1fr;
  height: 100%;
}

.shell__bar {
  display: flex;
  align-items: center;
  padding: 0 var(--t2-space-4);
  border-bottom: 1px solid var(--t2-border);
  background: var(--t2-surface);
}

.shell__name {
  font-weight: 600;
  color: var(--t2-accent);
}

.shell__main {
  min-height: 0;
}
</style>
