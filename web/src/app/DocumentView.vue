<script setup lang="ts">
// A development page: the document's store, as the subscription keeps it (T2.1).
import { DocumentPanel } from '../features/document'
import { useDocument } from './document'

const doc = useDocument()
</script>

<template>
  <DocumentPanel
    :status="doc.status"
    :version="doc.version"
    :entities="doc.entities"
    :jobs="doc.jobs"
  />
</template>
