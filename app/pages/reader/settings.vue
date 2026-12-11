<script setup lang="ts">
import { appDialog } from '~/utils/app-dialog'


import { authClient } from '~/utils/auth-client'

const { student, settings: globalSettings, saveSettings: pushSettings, clearStudent, restoreStudent } = useCurrentStudent()

if (!student.value) {
  await restoreStudent()
}

if (!student.value) {
  await navigateTo('/reader/profile')
}

const settings = reactive({ 
  dyslexiaFont: globalSettings.value.dyslexiaFont,
  language: globalSettings.value.language,
  theme: globalSettings.value.theme,
})

async function logout() {
  try {
    clearStudent()
    await authClient.signOut()
    window.location.href = '/auth'
  } catch (error) {
    console.error('Logout failed:', error)
  }
}

const newEmail = ref('')
const savingEmail = ref(false)

async function changeEmail() {
  if (!newEmail.value.trim()) return

  savingEmail.value = true

  try {
    await $fetch('/api/users/request-email-change', {
      method: 'POST',
      body: {
        email: newEmail.value.trim(),
      },
    })

    appDialog('Check your new email to confirm the change.')
    newEmail.value = ''
  } catch (error: any) {
    appDialog(error?.data?.statusMessage || 'Failed to request email change')
    console.error('Failed to request email change:', error)
  } finally {
    savingEmail.value = false
  }
}

// ── Theme class ── 
const themeClass = computed(() => {
  const t = globalSettings.value.theme === 'light' ? '' : `theme-${globalSettings.value.theme}`
  const d = settings.dyslexiaFont ? 'dyslexia-font' : ''
  return `reader-app ${t} ${d}`.trim()
})

// Watch for any changes to settings and automatically save using the composable
watch(settings, (newSettings) => {
  pushSettings(newSettings)
}, { deep: true })

</script>

<template>
  <div
    :class="themeClass"
    class="pb-32 px-4 pt-4 min-h-screen relative text-gray-800"
  >

    <ReaderEquippedBanner />
    <ReaderDecorations />
    <!-- TOP BAR -->
    <header
      class="relative w-full max-w-4xl mx-auto mb-8 flex justify-start items-center px-6 z-[200]"
    >
      <NuxtLink
        to="/reader"
        aria-label="Go to Reading Buddy home"
      >
        <img
          src="/reader-logo.png"
          alt="Reading Huddle"
          class="h-20 w-20 object-contain"
        />
      </NuxtLink>
    </header>

    <!-- MAIN CARD -->
    <div
      class="relative p-6 max-w-lg mx-auto space-y-4 bg-white mt-8 rounded-[2.5rem] border border-gray-200 shadow-xl"
    >
      <NuxtLink
        to="/reader"
        :aria-label="settings.language === 'es' ? 'Volver al lector' : 'Return to reader'"
        class="absolute top-3 right-5 text-2xl leading-none text-gray-500 transition-colors hover:text-red-600"
      >
        ×
      </NuxtLink>

      <!-- TITLE -->
      <div class="text-center mb-2">
        <div class="text-5xl mb-2">⚙️</div>
        <h2 class="font-heading text-3xl font-bold text-gray-800">
          Settings
        </h2>
      </div>

      <!-- PROFILE SWITCH -->
      <div>
        <label
          class="block text-[10px] font-black text-gray-600 uppercase tracking-widest mb-1.5"
        >
          Which Student?
        </label>

        <NuxtLink
          to="/reader/profile"
          class="w-full text-white font-bold py-3 rounded-xl transition-all hover:-translate-y-1 hover:shadow-lg active:scale-95 flex items-center justify-center gap-2 bg-[#e25d47]"
        >
          Switch Profile
        </NuxtLink>
      </div>

      <!-- DYSLEXIA -->
      <div class="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
        <div>
          <h4 class="font-bold text-sm text-gray-800">
            Dyslexia-Friendly Font
          </h4>
          <p class="text-xs text-gray-600">
            Uses Tahoma typeface
          </p>
        </div>

        <button
          @click="settings.dyslexiaFont = !settings.dyslexiaFont"
          :class="[
            'w-12 h-6 rounded-full transition-all relative',
            settings.dyslexiaFont ? 'bg-green-400' : 'bg-gray-300'
          ]"
        >
          <div
            :class="[
              'w-5 h-5 bg-white rounded-full shadow absolute top-0.5 transition-all',
              settings.dyslexiaFont ? 'right-0.5' : 'left-0.5'
            ]"
          />
        </button>
      </div>

      <!-- LANGUAGE -->
      <div class="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
        <div>
          <h4 class="font-bold text-sm text-gray-800">
            Language / Idioma
          </h4>

          <p class="text-xs text-gray-600">
            {{ settings.language === 'en' ? 'English' : 'Español' }}
          </p>
        </div>

        <button
          @click="settings.language = settings.language === 'en' ? 'es' : 'en'"
          class="bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg font-bold text-xs hover:bg-indigo-200 transition"
        >
          {{ settings.language === 'en' ? '🇪🇸 Español' : '🇺🇸 English' }}
        </button>
      </div>

      <!-- CHANGE EMAIL -->
      <div>
        <label
          class="block text-[10px] font-black text-gray-600 uppercase tracking-widest mb-1.5"
        >
          New email address *
        </label>

        <div class="p-3 bg-gray-50 rounded-xl space-y-3">
          <input
            v-model="newEmail" required
            type="email"
            placeholder="Enter new email"
            class="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900 placeholder:text-gray-500 outline-none focus:border-indigo-500"
          />

          <button
            @click="changeEmail"
            :disabled="savingEmail"
            class="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm py-3 rounded-xl shadow-md transition active:scale-95 disabled:opacity-50"
          >
            {{ savingEmail ? 'Updating...' : 'Update Email ✉️' }}
          </button>
        </div>
      </div>

      <NuxtLink to="/" class="block text-center font-semibold text-indigo-700 no-underline">
        {{ settings.language === 'es' ? 'Volver al portal' : 'Back to Portal' }}
      </NuxtLink>
      <button
        @click="logout"
        class="w-full bg-red-500 hover:bg-red-600 text-white font-bold text-base py-3 rounded-xl shadow-lg transition active:scale-95 mt-2"
      >
        Logout
      </button>

    </div>
  </div>
</template>

<style>
@import './reader.css';
</style>
