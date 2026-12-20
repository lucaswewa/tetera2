// Makes the app: its store, router and strings, around the shell, for the given host.
import { createPinia } from 'pinia'
import { createApp, watch } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import type { Host } from '../host'
import { useDocument } from './document'
import { useSession } from './session'
import AppShell from './AppShell.vue'
import { createStrings } from './strings'

export function createTetera2App(host: Host) {
  const app = createApp(AppShell)
  // Hash routes: the server needs no route but the page, and the build runs under any folder.
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path: '/', component: () => import('./WorkspaceView.vue') },
      { path: '/dev/document', component: () => import('./DocumentView.vue') },
    ],
  })
  app.use(createPinia()).use(router).use(createStrings())
  const session = useSession()
  session.start(host)
  // The document follows the core the session is connected to, and the next one it finds.
  const doc = useDocument()
  watch(
    () => session.connection,
    (connection) => {
      if (connection.state === 'connected') doc.follow(connection.endpoint)
    },
    { immediate: true },
  )
  return app
}
