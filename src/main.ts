import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'

import './assets/main.css'
import App from './App.vue'
import router from './router'
import { useAuthStore } from './stores/auth'

const app = createApp(App)

app.use(createPinia())

const authStore = useAuthStore()
await authStore.init()

app.use(router)
app.mount('#app')

// The router guard runs only on navigation. When the session ends on a page (sign-out, or a
// refresh token that the server refuses), go to the login page immediately.
watch(
  () => authStore.isAuthenticated,
  (signedIn) => {
    if (!signedIn) router.replace({ name: '/login' })
  },
)
