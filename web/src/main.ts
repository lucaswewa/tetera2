// Starts the app in the page, for the host the build is for.
import './ui/tokens.css'
import './ui/base.css'
import { createTetera2App } from './app/create'
import { createHost } from './host'

createTetera2App(await createHost()).mount('#app')
