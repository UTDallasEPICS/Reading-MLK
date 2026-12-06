<script setup lang="ts">
import { onBeforeRouteLeave } from 'vue-router'

definePageMeta({ ssr: false, layout: "coach" })

const builderSectionRef = ref<HTMLElement | null>(null)

const {
  builderSubTab, formTitle, editingFormId, draftFormId, formGroupId, draftSaveStatus, questions, minimumScheduleDate,
  formStartDate, formEndDate, formGroupStartDate, formGroupEndDate, historyWeekStart, historyStatusSelection, historyGroupStartDate, historyGroupEndDate, toggleHistoryStatus,
  formatDate, defaultQuestions, historySearchQuery,
  filteredPublishedForms, selectedFormDetails, viewFormDetails,
  draggedIdx, dragStart, onDrop,
  addQuestion, publishForm, saveDraft, editPublishedForm, deletePublishedForm, toggleFormPublish, loadPublishedForms,
} = useCoach()

let draftSaveTimer: ReturnType<typeof setTimeout> | null = null

const saveDraftAndReturn = async () => {
  if (draftSaveTimer) clearTimeout(draftSaveTimer)
  if (editingFormId.value && !draftFormId.value) {
    builderSubTab.value = 'history'
    return
  }

  try {
    await saveDraft()
    builderSubTab.value = 'history'
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Your draft could not be saved. Please try again.')
  }
}

const saveDraftBeforeExit = () => {
  if (builderSubTab.value !== 'creation') return
  if (editingFormId.value && !draftFormId.value) return
  if (draftSaveTimer) clearTimeout(draftSaveTimer)

  saveDraft().catch((error) => {
    console.error('Failed to save form draft before exit', error)
  })
}

watch(
  [builderSubTab, formTitle, formStartDate, formEndDate, formGroupStartDate, formGroupEndDate, questions],
  () => {
    if (draftSaveTimer) clearTimeout(draftSaveTimer)
    if (builderSubTab.value !== 'creation' || (editingFormId.value && !draftFormId.value)) return

    draftSaveTimer = setTimeout(() => {
      saveDraft().catch((error) => {
        console.error('Automatic form draft save failed', error)
      })
    }, 600)
  },
  { deep: true }
)

onBeforeRouteLeave(async () => {
  if (builderSubTab.value !== 'creation' || (editingFormId.value && !draftFormId.value)) return
  if (draftSaveTimer) clearTimeout(draftSaveTimer)

  try {
    await saveDraft()
  } catch {
    return window.confirm('The draft could not be saved. Leave this page anyway?')
  }
})

const questionTypeLabel = (type: string) => {
  if (type === 'text') return 'Discussion'
  if (type === 'mcq') return 'Multiple Choice'
  if (type === 'video') return 'Video'
  if (type === 'context') return 'Context'
  return type
}

const removeQuestion = (index: number) => {
  questions.value.splice(index, 1)
}

const handleBuilderEnter = (event: KeyboardEvent) => {
  const currentTarget = event.target as HTMLElement | null

  if (!currentTarget || !builderSectionRef.value) {
    return
  }

  const focusables = Array.from(
    builderSectionRef.value.querySelectorAll<HTMLElement>('[data-builder-field="true"]')
  )
  const currentIndex = focusables.indexOf(currentTarget)

  if (currentIndex === -1) {
    return
  }

  const nextField = focusables[currentIndex + 1]

  if (nextField) {
    nextField.focus()
    if ('select' in nextField && typeof nextField.select === 'function') {
      nextField.select()
    }
    return
  }

  publishForm()
}

onMounted(() => {
  loadPublishedForms()
  window.addEventListener('beforeunload', saveDraftBeforeExit)
  window.addEventListener('pagehide', saveDraftBeforeExit)
})

onBeforeUnmount(() => {
  if (draftSaveTimer) clearTimeout(draftSaveTimer)
  window.removeEventListener('beforeunload', saveDraftBeforeExit)
  window.removeEventListener('pagehide', saveDraftBeforeExit)
})

</script>

<template>
  <div class="builder-wrap">

    <!-- ══════════════════════════════════════════ -->
    <!--  FORM DETAILS MODAL                        -->
    <!-- ══════════════════════════════════════════ -->
    <Transition name="fade">
      <div v-if="selectedFormDetails" class="modal-backdrop">
        <div class="modal-overlay" @click="selectedFormDetails = null" />
        <div class="modal-box">

          <div class="modal-header">
            <div>
              <h3 class="modal-title">{{ selectedFormDetails.title }}</h3>
              <p class="modal-meta">{{ selectedFormDetails.day }} · {{ selectedFormDetails.date }}</p>
            </div>
            <button class="modal-close" @click="selectedFormDetails = null">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div class="modal-body">
            <div v-for="(q, idx) in selectedFormDetails.questions" :key="q.id" class="modal-step">
              <span class="step-badge">Step {{ Number(idx) + 1 }} · {{ q.type }}</span>
              <p class="step-text"><span v-html="q.text"></span></p>
              <p v-if="q.textEs" class="step-text-es"><span v-html="q.textEs"></span></p>
              <div v-if="q.reference" class="step-ref">
                <p class="step-ref-label">Answer / Reference</p>
                <p class="step-ref-val"><span v-html="q.reference"></span></p>
              </div>
              <div v-if="q.choices" class="step-choices">
                <div v-for="c in q.choices" :key="c.text"
                  class="step-choice"
                  :class="c.correct ? 'correct' : ''">{{ c.text }}</div>
              </div>
              <div v-if="q.url" class="step-url">
                <p class="step-ref-label">Video URL</p>
                <code class="step-code">{{ q.url }}</code>
              </div>
            </div>
          </div>

          <div class="modal-footer">
            <button class="btn-dark" @click="selectedFormDetails = null">Close Details</button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ══════════════════════════════════════════ -->
    <!--  CREATION SUB-TAB                          -->
    <!-- ══════════════════════════════════════════ -->
    <div v-if="builderSubTab === 'creation'" ref="builderSectionRef" class="creation-wrap">

      <!-- Top bar -->
      <div class="history-header">
        <h3 class="history-title">{{ editingFormId ? 'Editing Form' : draftFormId ? 'Editing Draft' : 'Build New Form' }}</h3>
        <button class="btn-indigo" @click="saveDraftAndReturn">
          Back
        </button>
      </div>

      <div class="creation-content">
        <div class="creation-main">
      <!-- Week & Day card -->
      <div class="section-card">

        <!-- Week row -->
        <div class="week-row">
          <div>
            <p class="field-hint">Selected Dates</p>
            <h4 class="week-label">{{ formStartDate && formEndDate ? 'From ' + formatDate(formStartDate) + ' to ' + formatDate(formEndDate) : 'Select dates' }}</h4>
          </div>
          <div>
            <label class="field-label">Form Start Date</label>
            <input v-model="formStartDate" :min="minimumScheduleDate()" :max="formEndDate >= minimumScheduleDate() ? formEndDate : undefined" type="date" class="input-base" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
          </div>
          <div>
            <label class="field-label">Form End Date</label>
            <input v-model="formEndDate" :min="formStartDate > minimumScheduleDate() ? formStartDate : minimumScheduleDate()" type="date" class="input-base" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
          </div>
        </div>

        <div class="week-row mt-4">
          <div>
            <p class="field-hint">Weekly Group Dates</p>
            <h4 class="week-label">{{ formGroupStartDate && formGroupEndDate ? 'From ' + formatDate(formGroupStartDate) + ' to ' + formatDate(formGroupEndDate) : 'Select dates' }}</h4>
          </div>
          <div>
            <label class="field-label">Weekly Start Date</label>
            <input v-model="formGroupStartDate" :min="minimumScheduleDate()" :max="formGroupEndDate >= minimumScheduleDate() ? formGroupEndDate : undefined" type="date" class="input-base" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
          </div>
          <div>
            <label class="field-label">Weekly End Date</label>
            <input v-model="formGroupEndDate" :min="formGroupStartDate > minimumScheduleDate() ? formGroupStartDate : minimumScheduleDate()" type="date" class="input-base" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
          </div>
        </div>

        <!-- Title + preview date -->
        <div class="title-row">
          <div class="flex-grow">
            <label class="field-label">Form Title</label>
            <input v-model="formTitle" type="text" placeholder="e.g. Kindness & Math Challenge" class="input-title" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
          </div>
        </div>
      </div>

      <!-- Add question buttons -->
      <div class="q-type-btns">
        <button @click="addQuestion('text')"    class="q-type-btn blue">+ Discussion</button>
        <button @click="addQuestion('mcq')"     class="q-type-btn green">+ Multiple Choice</button>
        <button @click="addQuestion('video')"   class="q-type-btn red">+ Video Embed</button>
        <button @click="addQuestion('context')" class="q-type-btn gray">+ Context Block</button>
      </div>

      <!-- Question list -->
      <div class="q-list">
        <div v-if="questions.length === 0" class="q-empty">No questions yet. Add one above!</div>

        <div
          v-for="(q, index) in questions"
          :key="q.id"
          class="q-card"
        >
          <button class="q-remove" @click.stop="questions.splice(index, 1)">✕</button>

          <!-- Type badge -->
          <span class="q-badge ml-6 mb-4 inline-block"
            :class="{
              'blue':  q.type === 'text',
              'green': q.type === 'mcq',
              'red':   q.type === 'video',
              'gray':  q.type === 'context',
            }">
            {{ q.type === 'text' ? 'Discussion' : q.type === 'mcq' ? 'Multiple Choice' : q.type === 'video' ? 'Video' : 'Context' }}
          </span>

          <div class="ml-6 space-y-4">
            <!-- Text / MCQ fields -->
            <div v-if="['text','mcq'].includes(q.type)">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="field-label">Question (English)</label>
                  <RichTextEditor v-model="q.text" placeholder="Enter question in English..." :rows="2" />
                </div>
                <div>
                  <label class="field-label">Question (Spanish)</label>
                  <RichTextEditor v-model="q.textEs" placeholder="Ingrese pregunta en Español..." :rows="2" />
                </div>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div>
                  <label class="field-label">Answer (English)</label>
                  <RichTextEditor v-model="q.reference" placeholder="Correct answer..." :rows="2" />
                </div>
                <div>
                  <label class="field-label">Answer (Spanish)</label>
                  <RichTextEditor v-model="q.referenceEs" placeholder="Respuesta correcta..." :rows="2" />
                </div>
              </div>
            </div>

            <!-- MCQ Choices -->
            <div v-if="q.type === 'mcq'" class="space-y-3">
              <label class="field-label">Answer Choices</label>
              <div v-for="(choice, ci) in q.choices" :key="ci" class="flex items-center gap-3">
                <span class="choice-letter" :class="choice.correct ? 'correct' : ''">
                  {{ String.fromCharCode(65 + Number(ci)) }}
                </span>
                <input v-model="choice.text" type="text" :placeholder="'Choice ' + String.fromCharCode(65 + Number(ci)) + '...'" class="input-field flex-grow" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
                <button
                  class="btn-correct"
                  :class="choice.correct ? 'active' : ''"
                  @click="q.choices.forEach((c: any) => c.correct = false); choice.correct = true"
                >{{ choice.correct ? '✓ Correct' : 'Set Correct' }}</button>
                <button class="q-remove-inline" @click="q.choices.splice(ci, 1)">✕</button>
              </div>
              <button class="btn-add-choice" @click="q.choices.push({ text: '', correct: false })">+ Add Choice</button>
            </div>

            <!-- Video fields -->
            <div v-if="q.type === 'video'" class="space-y-4">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label class="field-label">Text (English)</label>
                  <RichTextEditor v-model="q.text" placeholder="Provide context for the video..." :rows="3" />
                </div>
                <div>
                  <label class="field-label">Text (Spanish)</label>
                  <RichTextEditor v-model="q.textEs" placeholder="Proporcione contexto para el video..." :rows="3" />
                </div>
              </div>
              <div>
                <label class="field-label">YouTube URL</label>
                <input v-model="q.url" type="text" placeholder="https://youtu.be/..." class="input-field" data-builder-field="true" @keydown.enter.prevent="handleBuilderEnter" />
              </div>
            </div>

            <!-- Context block -->
            <div v-if="q.type === 'context'" class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="field-label">Context (English)</label>
                <RichTextEditor v-model="q.text" placeholder="Read this paragraph first..." :rows="3" />
              </div>
              <div>
                <label class="field-label">Context (Spanish)</label>
                <RichTextEditor v-model="q.textEs" placeholder="Lea este párrafo primero..." :rows="3" />
              </div>
            </div>
          </div>
        </div>
      </div>
        </div>

        <aside class="preview-panel">
          <h4 class="preview-title">Form Structure Preview</h4>
          <p class="preview-subtitle">Drag items here to reorder questions in the form.</p>

          <template v-if="editingFormId && !draftFormId">
            <button class="btn-indigo preview-cancel-btn" @click="publishForm">Update Form</button>
            <button
              class="btn-ghost preview-cancel-btn"
              @click="editingFormId = null; formTitle = ''; questions = defaultQuestions(); builderSubTab = 'history'"
            >Cancel</button>
          </template>
          <template v-else>
            <button
              class="btn-ghost preview-cancel-btn"
              @click="saveDraftAndReturn"
            >Save Draft & Exit</button>
            <p v-if="draftSaveStatus !== 'idle'" class="text-xs font-semibold text-center" :class="draftSaveStatus === 'error' ? 'text-red-600' : 'text-gray-500'">
              {{ draftSaveStatus === 'saving' ? 'Saving draft…' : draftSaveStatus === 'saved' ? 'Draft saved' : 'Draft save failed' }}
            </p>
            <button class="btn-indigo preview-cancel-btn" @click="publishForm">Publish Form</button>
          </template>

          <div class="preview-list">
            <div v-if="questions.length === 0" class="preview-empty">No questions to preview yet.</div>

            <div
              v-for="(q, index) in questions"
              :key="`preview-${q.id}`"
              class="preview-item"
              draggable="true"
              @dragstart="dragStart($event, index)"
              @dragover.prevent
              @drop="onDrop($event, index)"
            >
              <div class="preview-item-content">
                <span class="preview-index">Question {{ Number(index) + 1 }}</span>
                <span class="preview-type">{{ questionTypeLabel(q.type) }}</span>
              </div>
              <button class="preview-item-delete" @click.stop="removeQuestion(index)">✕</button>
            </div>
          </div>
        </aside>
      </div>
      <div v-if="editingFormId || draftFormId" class="editor-bottom-actions">
        <button class="btn-danger" @click="deletePublishedForm">
          {{ draftFormId ? 'Delete Draft' : 'Delete Form' }}
        </button>
      </div>
    </div>

    <!-- ══════════════════════════════════════════ -->
    <!--  HISTORY SUB-TAB                           -->
    <!-- ══════════════════════════════════════════ -->
    <div v-if="builderSubTab === 'history'" class="history-wrap">

      <div class="history-header">
        <h3 class="history-title">Published Curriculums History</h3>
        <button
          class="btn-indigo"
          @click="builderSubTab = 'creation'; editingFormId = null; draftFormId = null; formGroupId = null; formGroupStartDate = formStartDate; formGroupEndDate = formEndDate; draftSaveStatus = 'idle'; formTitle = ''; questions = defaultQuestions()"
        >+ Create New Form</button>
      </div>

      <!-- Filters -->
      <div class="section-card">
        <div>
          <label class="field-label" for="form-search">Search forms</label>
          <input id="form-search" v-model="historySearchQuery" type="search" class="input-base w-full" placeholder="Search by form name..." />
        </div>
        <div class="history-filters-grid">
          <div>
            <label class="field-label">Weekly Date (Find Matching Form Group)</label>
            <input v-model="historyWeekStart" type="date" class="input-base" />
          </div>

          <div>
            <label class="field-label">Status</label>
            <div class="status-filter-btns">
              <button
                class="status-filter-btn"
                :class="historyStatusSelection.includes('published') ? 'active' : ''"
                @click="toggleHistoryStatus('published')"
              >Published</button>
              <button
                class="status-filter-btn"
                :class="historyStatusSelection.includes('unpublished') ? 'active' : ''"
                @click="toggleHistoryStatus('unpublished')"
              >Unpublished</button>
            </div>
          </div>

          <div>
            <label class="field-label">Form Start (From)</label>
            <input v-model="historyGroupStartDate" type="date" class="input-base" />
          </div>

          <div>
            <label class="field-label">Form Start (To)</label>
            <input v-model="historyGroupEndDate" type="date" class="input-base" />
          </div>
        </div>
      </div>

      <!-- Form rows -->
      <div class="space-y-3">
        <div
          v-for="form in filteredPublishedForms" :key="form.id"
          class="form-row"
          :class="form.status === 'Unpublished' ? 'opacity-60' : ''"
        >
          <!-- Week/day badge -->
          <div class="week-badge">
            <span class="week-badge-label">Week Of</span>
            <span v-if="form.weekStart" class="week-badge-date">{{ form.weekStart }}</span>
            <span class="week-badge-day">{{ form.day || 'Daily' }}</span>
          </div>

          <div class="flex-grow">
            <h4 class="form-row-title">{{ form.title }}</h4>
            <p class="form-row-meta">
              Calculated Date: <span class="text-gray-600">{{ form.date }}</span>
              · {{ form.questions.length }} questions
            </p>
          </div>

          <div class="form-row-actions">
            <span class="status-pill" :class="form.status === 'Active' ? 'active' : 'inactive'">{{ form.status }}</span>
            <button class="btn-sm-indigo" @click="viewFormDetails(form)">Details</button>
            <button class="btn-sm-indigo" @click="editPublishedForm(form)">Edit</button>
            <button
              class="btn-sm"
              :class="form.status === 'Active' ? 'danger' : 'success'"
              @click="toggleFormPublish(form)"
            >{{ form.status === 'Active' ? 'Unpublish' : 'Republish' }}</button>
          </div>
        </div>

        <div v-if="filteredPublishedForms.length === 0" class="q-empty">
          No forms found for the selected filters.
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
@import './styles/builder.css';
</style>
