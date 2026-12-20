<script setup lang="ts">
// The app's frame: its bar, and the route's view below it.
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <div class="shell">
    <header class="shell__bar">
      <span class="shell__name">{{ t('app.title') }}</span>
      <nav class="shell__nav">
        <RouterLink to="/">{{ t('app.workspace') }}</RouterLink>
        <RouterLink to="/dev/document">{{ t('app.document') }}</RouterLink>
      </nav>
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

.shell__nav {
  display: flex;
  gap: var(--t2-space-3);
  margin-left: var(--t2-space-4);
}

.shell__nav a {
  color: var(--t2-text-muted);
  text-decoration: none;
}

.shell__nav a.router-link-exact-active {
  color: var(--t2-text);
}

.shell__main {
  min-height: 0;
}
</style>
