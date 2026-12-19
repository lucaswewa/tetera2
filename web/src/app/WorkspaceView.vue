<script setup lang="ts">
// The workspace: the viewport, with the panels beside it. A dock layout comes later.
import { StatusPanel } from '../features/status'
import { Viewport } from '../viewport'
import { useSession } from './session'

const session = useSession()
</script>

<template>
  <div class="workspace">
    <Viewport class="workspace__viewport" @probed="session.probed" />
    <aside class="workspace__side">
      <StatusPanel
        :host-kind="session.hostKind"
        :connection="session.connection"
        :probe="session.probe"
      />
    </aside>
  </div>
</template>

<style scoped>
.workspace {
  display: grid;
  grid-template-columns: 1fr 320px;
  height: 100%;
  min-height: 0;
}

.workspace__viewport {
  height: 100%;
}

.workspace__side {
  border-left: 1px solid var(--t2-border);
  background: var(--t2-surface);
  overflow: auto;
}
</style>
