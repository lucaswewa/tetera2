<script setup lang="ts">
// Where the app stands: its host, its core, and what it can draw with.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CoreStatus } from '../../api'
import type { Host } from '../../host'
import { Badge } from '../../ui'
import type { GpuProbe } from '../../viewport'

const props = defineProps<{
  hostKind: Host['kind']
  connection: CoreStatus
  probe: GpuProbe | { readonly state: 'probing' }
}>()

const { t, n } = useI18n()

const core = computed(() => {
  const c = props.connection
  switch (c.state) {
    case 'connecting':
      return { tone: 'neutral' as const, text: t('status.core.connecting') }
    case 'connected':
      return {
        tone: 'good' as const,
        text: t('status.core.connected', { version: c.apiVersion }),
        detail: c.endpoint.url,
      }
    case 'incompatible':
      return {
        tone: 'bad' as const,
        text: t(c.place === 'too-old' ? 'status.core.tooOld' : 'status.core.tooNew', {
          version: c.apiVersion,
          supported: c.supported,
        }),
        detail: c.endpoint.url,
      }
    case 'unreachable':
      return { tone: 'warn' as const, text: t('status.core.unreachable'), detail: c.reason }
    case 'gone':
      return { tone: 'bad' as const, text: t('status.core.gone'), detail: c.reason }
  }
  return { tone: 'neutral' as const, text: '' }
})

const gpu = computed(() => {
  const p = props.probe
  switch (p.state) {
    case 'probing':
      return { tone: 'neutral' as const, text: t('status.gpu.probing') }
    case 'available':
      return { tone: 'good' as const, text: p.adapter }
    case 'unavailable':
      return { tone: 'bad' as const, text: t('status.gpu.unavailable'), detail: p.reason }
  }
  return { tone: 'neutral' as const, text: '' }
})

const mib = (bytes: number) => t('status.gpu.mib', { size: n(Math.floor(bytes / 2 ** 20)) })
</script>

<template>
  <section class="status" :aria-label="t('status.heading')">
    <h2 class="status__heading">{{ t('status.heading') }}</h2>
    <dl class="status__rows">
      <dt>{{ t('status.host.label') }}</dt>
      <dd data-testid="host-status">
        <Badge tone="neutral">{{ t(`status.host.${hostKind}`) }}</Badge>
      </dd>
      <dt>{{ t('status.core.label') }}</dt>
      <dd data-testid="core-status">
        <Badge :tone="core.tone" :detail="core.detail">{{ core.text }}</Badge>
      </dd>
      <dt>{{ t('status.gpu.label') }}</dt>
      <dd data-testid="gpu-status">
        <Badge :tone="gpu.tone" :detail="gpu.detail">{{ gpu.text }}</Badge>
      </dd>
      <template v-if="probe.state === 'available'">
        <dt>{{ t('status.gpu.maxBufferSize') }}</dt>
        <dd>{{ mib(probe.limits.maxBufferSize) }}</dd>
        <dt>{{ t('status.gpu.maxStorageBufferBindingSize') }}</dt>
        <dd>{{ mib(probe.limits.maxStorageBufferBindingSize) }}</dd>
        <dt>{{ t('status.gpu.maxTextureDimension3D') }}</dt>
        <dd>{{ n(probe.limits.maxTextureDimension3D) }}</dd>
      </template>
    </dl>
  </section>
</template>

<style scoped>
.status {
  padding: var(--t2-space-4);
}

.status__heading {
  margin: 0 0 var(--t2-space-3);
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--t2-text-muted);
}

.status__rows {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--t2-space-2) var(--t2-space-3);
  margin: 0;
}

.status__rows dt {
  color: var(--t2-text-muted);
}

.status__rows dd {
  margin: 0;
  min-width: 0;
}
</style>
