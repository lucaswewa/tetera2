<script setup lang="ts">
// The document as the page holds it: where its subscription stands, its entities and the jobs
// running. A development page's panel for now (T2.1).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Entity, FollowStatus, Job, Version } from '../../api'
import { Badge } from '../../ui'

const props = defineProps<{
  status: FollowStatus | { readonly state: 'idle' }
  version: Version | undefined
  entities: readonly Entity[]
  jobs: readonly Job[]
}>()

const { t, n } = useI18n()

const following = computed(() => {
  const s = props.status
  switch (s.state) {
    case 'idle':
      return { tone: 'neutral' as const, text: t('document.status.idle') }
    case 'connecting':
      return { tone: 'neutral' as const, text: t('document.status.connecting') }
    case 'following':
      return {
        tone: 'good' as const,
        text: t('document.status.following', { version: props.version ?? 0 }),
      }
    case 'resuming':
      return { tone: 'warn' as const, text: t('document.status.resuming'), detail: s.reason }
    case 'refused':
      return { tone: 'bad' as const, text: t('document.status.refused'), detail: s.reason }
  }
  // Each state has its case above; Vue's lint can't tell.
  return { tone: 'neutral' as const, text: '' }
})

/** Where an entity is: its transform's translation, the last column. */
function position(entity: Entity) {
  return entity.transform
    .slice(12, 15)
    .map((x) => n(x, { maximumFractionDigits: 3 }))
    .join(', ')
}

/** Its data's names, each with the start of its handle. */
function data(entity: Entity) {
  return Object.entries(entity.data)
    .map(([name, handle]) => `${name} ${handle.slice(0, 8)}…`)
    .join(', ')
}
</script>

<template>
  <section class="document" aria-labelledby="document-heading">
    <h2 id="document-heading" class="document__heading">{{ t('document.heading') }}</h2>
    <p class="document__line">
      <span data-testid="document-status">
        <Badge :tone="following.tone" :detail="following.detail">{{ following.text }}</Badge>
      </span>
      <span data-testid="document-count">{{ t('document.count', entities.length) }}</span>
    </p>
    <table v-if="entities.length > 0" class="document__entities" data-testid="document-entities">
      <thead>
        <tr>
          <th>{{ t('document.columns.id') }}</th>
          <th>{{ t('document.columns.kind') }}</th>
          <th>{{ t('document.columns.position') }}</th>
          <th>{{ t('document.columns.data') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entity in entities" :key="entity.id" :data-entity="entity.id">
          <td>{{ entity.id }}</td>
          <td>{{ entity.kind }}</td>
          <td>{{ position(entity) }}</td>
          <td>{{ data(entity) }}</td>
        </tr>
      </tbody>
    </table>
    <template v-if="jobs.length > 0">
      <h3 class="document__subheading">{{ t('document.jobs') }}</h3>
      <ul class="document__jobs" data-testid="document-jobs">
        <li v-for="job in jobs" :key="job.id">
          {{ t('document.job', { id: job.id, status: job.status }) }}
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.document {
  padding: var(--t2-space-4);
}

.document__heading,
.document__subheading {
  margin: 0 0 var(--t2-space-3);
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--t2-text-muted);
}

.document__subheading {
  margin-top: var(--t2-space-4);
}

.document__line {
  display: flex;
  gap: var(--t2-space-3);
  align-items: center;
  margin: 0 0 var(--t2-space-3);
}

.document__entities {
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}

.document__entities th,
.document__entities td {
  padding: var(--t2-space-1) var(--t2-space-3) var(--t2-space-1) 0;
  text-align: left;
}

.document__entities th {
  color: var(--t2-text-muted);
  font-weight: 500;
}

.document__jobs {
  margin: 0;
  padding-left: var(--t2-space-4);
}
</style>
