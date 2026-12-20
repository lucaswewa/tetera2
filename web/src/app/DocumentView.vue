<script setup lang="ts">
// A development page: the document's store, as the subscription keeps it (T2.1), and the
// commands sent from here, with their states (T2.2).
import { CommandsPanel } from '../features/commands'
import { DocumentPanel } from '../features/document'
import { useDocument } from './document'

const doc = useDocument()

/** Adds a marker somewhere near the origin; where it stands shows in the commands' panel. */
function addMarker() {
  const near = () => Math.round((Math.random() * 2 - 1) * 100) / 100
  doc
    .send('add_entity', {
      kind: 'marker',
      transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, near(), near(), near(), 1],
      material: { color: [1, 0.6, 0.2], opacity: 1 },
    })
    .catch(() => undefined)
}
</script>

<template>
  <div class="document-view">
    <DocumentPanel
      :status="doc.status"
      :version="doc.version"
      :entities="doc.entities"
      :jobs="doc.jobs"
    />
    <CommandsPanel
      :commands="doc.commands"
      :disabled="doc.status.state === 'idle'"
      @add="addMarker"
    />
  </div>
</template>

<style scoped>
.document-view {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
}
</style>
