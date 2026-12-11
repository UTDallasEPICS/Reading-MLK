<script setup lang="ts">
import { appDialog } from '~/utils/app-dialog'

import { authClient } from '~/utils/auth-client'
import { getUserErrorMessage } from '~/utils/user-error'
definePageMeta({ layout: 'coach' })

const { data: classes, refresh, error } = await useFetch('/api/admin/classes')
const { data: profile } = await useFetch('/api/coach/profile')
const { data: session } = await authClient.useSession(useFetch)
const editing = ref('')
const name = ref('')
const busy = ref(false)
const school = reactive({ school: profile.value?.school ?? '', district: profile.value?.district ?? '', zipcode: profile.value?.zipcode ?? '' })

async function save(section: 'class' | 'school') {
  if (busy.value) return
  busy.value = true
  try {
    if (section === 'class') {
      await $fetch('/api/admin/classes', { method: 'PATCH', body: { joinToken: editing.value, name: name.value } })
      await refreshNuxtData()
      editing.value = ''
    } else {
      await $fetch('/api/coach/profile', { method: 'PATCH', body: school })
      await refreshNuxtData()
      appDialog('School information saved.')
    }
  } catch (error) {
    appDialog(getUserErrorMessage(error, 'Your changes could not be saved.'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="management-page space-y-5">
    <div class="page-heading"><h2>Class Management</h2></div>
    <div class="form-card space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h3 class="text-xl font-bold">Your classes</h3>
        <NuxtLink to="/coach/create-class" class="create-button">Create class</NuxtLink>
      </div>
      <p v-if="error" role="alert">Classes could not be loaded. <button @click="refresh()">Retry</button></p>
      <p v-else-if="!classes?.length">Create your first class to get started.</p>
      <article v-for="item in classes" :key="item.joinToken" class="border-t border-slate-200 pt-4">
        <form v-if="editing === item.joinToken" class="class-form" @submit.prevent="save('class')">
          <label class="field">Class name * <input v-model="name" required maxlength="120"></label>
          <div class="flex gap-3"><button class="create-button" :disabled="busy">Save name</button>
            <button type="button" @click="editing = ''">Cancel</button></div>
        </form>
        <div v-else class="flex flex-wrap items-center gap-4">
          <div class="flex-1"><strong>{{ item.name }}</strong><p>Join code · {{ item.joinToken }}</p></div>
          <button @click="editing = item.joinToken; name = item.name">Rename</button>
          <NuxtLink class="create-button" :to="{ path: '/coach', query: { class: item.joinToken } }">Open class</NuxtLink>
        </div>
      </article>
    </div>
    <form v-if="profile" class="form-card class-form" @submit.prevent="save('school')">
      <h3 class="text-xl font-bold">Your school information</h3>
      <p v-if="profile.tag.startsWith('teacher')">School changes are sent for teacher verification.</p>
      <label class="field">School * <input v-model="school.school" maxlength="160" required></label>
      <label class="field">School district * <input v-model="school.district" maxlength="160" required></label>
      <label class="field">ZIP code * <input v-model="school.zipcode" required inputmode="numeric" pattern="[0-9]{5}" maxlength="5"></label>
      <button class="create-button" :disabled="busy">Save school information</button>
    </form>
    <NuxtLink v-if="session?.user.role === 'admin'" to="/admin" class="underline">Back to Administration</NuxtLink>
  </section>
</template>

<style scoped src="./create-class.css"></style>

<style scoped>
.management-page { max-width: 64rem; margin: 0 auto; }
.management-page .form-card { gap: 1rem; padding: 1.25rem; overflow: visible; }
</style>
