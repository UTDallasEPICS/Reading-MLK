<!-- layouts/coach.vue -->
<script setup lang="ts">
const savedSidebarHidden = useCookie<boolean>('sidebar-hidden', { default: () => false })
const route = useRoute()
const { data: coachProfile } = await useFetch<{ tag: string; verified: boolean } | null>('/api/coach/profile')
const selectedClassToken = useCookie<string | null>('selected-class-token', {
  sameSite: 'lax',
})
const routeClassToken = computed(() => {
  const classQuery = route.query.class
  return Array.isArray(classQuery) ? classQuery[0] : classQuery
})

const { data: classes } = await useFetch('/api/admin/classes')
const creatingFirstClass = computed(() => route.path === '/coach/create-class' && classes.value?.length === 0)
const setupSidebarHidden = ref(true)
watch(creatingFirstClass, () => { setupSidebarHidden.value = true })

const sidebarHidden = computed({
  get: () => creatingFirstClass.value ? setupSidebarHidden.value : savedSidebarHidden.value,
  set(hidden: boolean) {
    if (creatingFirstClass.value) setupSidebarHidden.value = hidden
    else savedSidebarHidden.value = hidden
  },
})

const currentClass = computed(() => classes.value?.find(item =>
  item.joinToken === (routeClassToken.value || selectedClassToken.value)
))

watchEffect(() => {
  if (routeClassToken.value) {
    selectedClassToken.value = routeClassToken.value
  }
})

function navigateWithinClass(path: string) {
  const classToken = routeClassToken.value || selectedClassToken.value

  return navigateTo({
    path,
    query: classToken ? { class: classToken } : {},
  })
}
</script>

<template>
  <div class="rh-coach-wrap">
    <aside id="portal-navigation" v-show="!sidebarHidden" class="rh-sidebar">
      <div class="rh-sidebar-inner">
        <div class="rh-logo">
          <img src="/logo.png" alt="Reading Huddle" class="rh-logo-image" />
          <div class="rh-logo-sub">Reading Coach Portal</div>
        </div>

        <p class="rh-nav-label">Reading Coach Tools</p>
        <nav class="rh-nav">
          <button @click="navigateWithinClass('/coach')"               class="rh-nav-btn" :class="{ 'rh-nav-active': route.path === '/coach' }">Dashboard</button>
          <button @click="navigateWithinClass('/coach/builder')"       class="rh-nav-btn" :class="{ 'rh-nav-active': route.path === '/coach/builder' }">Form Builder</button>
          <button @click="navigateWithinClass('/coach/progress')"      class="rh-nav-btn" :class="{ 'rh-nav-active': route.path === '/coach/progress' }">Class Progress</button>
          <button @click="navigateWithinClass('/coach/announcements')" class="rh-nav-btn" :class="{ 'rh-nav-active': route.path === '/coach/announcements' }">Announcements</button>
          <NuxtLink to="/coach/classes" class="rh-nav-btn" exact-active-class="rh-nav-active">Class Management</NuxtLink>
        </nav>
      </div>

      <div class="rh-sidebar-footer">
        <NuxtLink to="/" class="rh-back-link">← Back to Portal</NuxtLink>
        <LogoutButton class="rh-logout-link" />
      </div>
    </aside>

    <div class="rh-workspace">
      <header class="rh-header">
        <div>
          <p class="rh-header-label">Reading Huddle</p>
          <h1 class="rh-header-title">{{ route.path !== '/coach/classes' && route.path !== '/coach/create-class' && currentClass ? currentClass.name : 'Reading Coach' }}</h1>
          <span v-if="coachProfile?.verified" class="rh-verified-badge">Verified Teacher</span>
          <span v-else-if="coachProfile?.tag === 'teacher'" class="rh-pending-badge">Verification pending</span>
        </div>

        <button type="button" aria-controls="portal-navigation" :aria-expanded="!sidebarHidden" @click="sidebarHidden = !sidebarHidden">
          {{ sidebarHidden ? 'Show sidebar' : 'Hide sidebar' }}
        </button>
      </header>

      <div class="rh-main">
        <slot />
      </div>
    </div>
  </div>
</template>

<style>
@import './coach.css';
</style>
