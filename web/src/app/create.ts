// Makes the app: its store, router and strings, around the shell, for the given host.
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import type { Host } from '../host'
import { useSession } from './session'
import AppShell from './AppShell.vue'
import { createStrings } from './strings'

export function createTetera2App(host: Host) {
  const app = createApp(AppShell)
  // Hash routes: the server needs no route but the page, and the build runs under any folder.
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [{ path: '/', component: () => import('./WorkspaceView.vue') }],
  })
  app.use(createPinia()).use(router).use(createStrings())
  void useSession().start(host)
  return app
}
