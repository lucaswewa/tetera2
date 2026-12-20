// The app's strings, by key, through vue-i18n's Composition API. English only for now.
import { createI18n } from 'vue-i18n'

const en = {
  app: {
    title: 'tetera2',
  },
  status: {
    heading: 'Status',
    host: { label: 'Host', browser: 'Browser', desktop: 'Desktop' },
    core: {
      label: 'Core',
      connecting: 'Connecting…',
      connected: 'Connected, API {version}',
      tooOld: 'API {version} is too old: this app needs {supported}',
      tooNew: 'API {version} is too new: this app needs {supported}',
      unreachable: 'Not reachable',
      gone: 'Stopped answering',
    },
    gpu: {
      label: 'WebGPU',
      probing: 'Checking…',
      unavailable: 'Unavailable',
      maxBufferSize: 'Largest buffer',
      maxStorageBufferBindingSize: 'Largest storage binding',
      maxTextureDimension3D: 'Largest 3D texture side',
      mib: '{size} MiB',
    },
  },
}

export function createStrings() {
  return createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages: { en } })
}
