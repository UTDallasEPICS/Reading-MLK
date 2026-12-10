// composables/useCoach.ts
// Place this at: app/composables/useCoach.ts

export const useCoach = () => {
  const { classId } = useSelectedClass()
  const callFormApi = async <T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', params: Record<string, unknown> = {}, body?: Record<string, unknown>): Promise<T> => {
    if (!classId.value) {
      throw new Error('Select a class before managing forms')
    }

    const scopedParams = {
      ...params,
      ...(method === 'DELETE' ? body : {}),
      classId: classId.value,
    }
    const scopedBody = { ...body, classId: classId.value }
    const queryString = method === 'GET' || method === 'DELETE'
      ? `?${new URLSearchParams(Object.entries(scopedParams).reduce((acc, [key, value]) => {
          if (value !== undefined && value !== null) {
            acc[key] = String(value)
          }

          return acc
        }, {} as Record<string, string>)).toString()}`
      : ''

    return await $fetch<T>(`/api/form${queryString}`, {
      method,
      body: method === 'GET' || method === 'DELETE' ? undefined : scopedBody,
    })
  }

  const parseLocalDate = (value: string) => {
    if (!value) return null

    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!match) return null

    const [, year, month, day] = match
    const parsed = new Date(Number(year), Number(month) - 1, Number(day))

    return Number.isNaN(parsed.getTime()) ? null : parsed
  }

  const formatYmdLocal = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const parseDateToYmd = (value: string) => {
    const parsed = parseLocalDate(value.split('T')[0] ?? value)

    if (parsed) {
      return formatYmdLocal(parsed)
    }

    const fallback = new Date(value)
    if (Number.isNaN(fallback.getTime())) {
      return ''
    }

    return formatYmdLocal(fallback)
  }

  const buildQuestionOptions = (question: any) => ({
    textEs: question.textEs ?? '',
    reference: question.reference ?? '',
    referenceEs: question.referenceEs ?? '',
    url: question.url ?? '',
    ...(question.type === 'video' ? { askBook: question.askBook !== false } : {}),
    choices: Array.isArray(question.choices) ? question.choices : [],
  })

  const toApiQuestionText = (question: any, fallbackTitle: string) => {
    if (typeof question.text === 'string' && question.text.trim()) {
      return question.text.trim()
    }

    if (typeof question.reference === 'string' && question.reference.trim()) {
      return question.reference.trim()
    }

    return fallbackTitle || 'Untitled question'
  }

  const mapApiFormToUi = (form: any) => {
    const questionList = Array.isArray(form.questions) ? form.questions : []

    return {
      id: Number(form.id),
      startDate: parseDateToYmd(form.startDate || ''),
      endDate: parseDateToYmd(form.endDate || ''),
      formGroup: Number(form.formGroup),
      day: form.day || 'Monday',
      title: form.title || `Form ${form.id}`,
      date: form.date || formatDate(form.startDate || ''),
      status: form.status || (form.published ? 'Active' : 'Unpublished'),
      questions: questionList.map((question: any, index: number) => ({
        id: Number(question.id ?? index + 1),
        type: question.type || question.questionType || 'text',
        text: question.text || question.questionText || '',
        textEs: question.questionOptions?.textEs || '',
        reference: question.questionOptions?.reference || '',
        referenceEs: question.questionOptions?.referenceEs || '',
        url: question.questionOptions?.url || '',
        ...(question.questionType === 'video' || question.type === 'video' ? { askBook: question.questionOptions?.askBook !== false } : {}),
        choices: Array.isArray(question.questionOptions?.choices) ? question.questionOptions.choices : question.choices,
      })),
    }
  }

  // ── Builder state ──
  const builderSubTab  = useState<'history' | 'creation'>('builderSubTab', () => 'history')
  const formTitle      = useState('formTitle', () => '')
  const editingFormId  = useState<number | null>('editingFormId', () => null)
  const draftFormId    = useState<number | null>('draftFormId', () => null)
  const isPublishingForm = useState('isPublishingForm', () => false)
  const draftSaveStatus = useState<'idle' | 'saving' | 'saved' | 'error'>('draftSaveStatus', () => 'idle')
  const questions      = useState<any[]>('questions', () => [])

  // Announcements retain their Monday-based filter.
  const todayDate = new Date()
  const dayOff = (todayDate.getDay() + 6) % 7
  const mon = new Date(todayDate)
  mon.setDate(todayDate.getDate() - dayOff)
  const monStr = formatYmdLocal(mon)
  const todayStr = formatYmdLocal(todayDate)
  const minimumScheduleDate = () => formatYmdLocal(new Date())

  const formStartDate    = useState('formStartDate', () => todayStr)
  const formEndDate      = useState('formEndDate', () => todayStr)
  watch(formStartDate, (startDate) => {
    if (parseLocalDate(startDate) && formEndDate.value && formEndDate.value < startDate) {
      formEndDate.value = startDate
    }
  }, { immediate: true })
  const historyStatusSelection = useState<Array<'published' | 'unpublished'>>('historyStatusSelection', () => ['published', 'unpublished'])
  const historyStartFrom = useState('historyStartFrom', () => '')
  const historyStartTo = useState('historyStartTo', () => '')
  const historySearchQuery = useState('historySearchQuery', () => '')
  const selectedFormDetails = useState<any | null>('selectedFormDetails', () => null)

  const toggleHistoryStatus = (value: 'published' | 'unpublished') => {
    if (historyStatusSelection.value.includes(value)) {
      historyStatusSelection.value = historyStatusSelection.value.filter((selected) => selected !== value)
      return
    }

    historyStatusSelection.value = [...historyStatusSelection.value, value]
  }

  const getScheduleDateError = () => {
    if (!parseLocalDate(formStartDate.value)) return 'Please select a valid form start date'

    const formId = editingFormId.value ?? draftFormId.value
    const existingForm = publishedForms.value.find((form) => Number(form.id) === Number(formId))
    const keepOpenEnded = existingForm && !existingForm.endDate && !formEndDate.value
    if (!keepOpenEnded && !parseLocalDate(formEndDate.value)) return 'Please select a valid form end date'
    if (formEndDate.value && formEndDate.value < formStartDate.value) return 'The form end date must be on or after the form start date'
    const scheduleDates = [
      { label: 'Form start date', value: formStartDate.value, original: existingForm?.startDate },
      { label: 'Form end date', value: formEndDate.value, original: existingForm?.endDate },
    ]

    for (const date of scheduleDates) {
      if (date.value && date.value < minimumScheduleDate() && date.value !== date.original) {
        return `${date.label} cannot be in the past`
      }
    }

    return ''
  }

  // ── Helpers ──
  const formatDate = (dateStr: string): string => {
    if (!dateStr) return ''

    const parsed = parseLocalDate(dateStr)
    if (!parsed) return ''

    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  }

  const defaultQuestions = (): any[] => [
    { id: Date.now(),     type: 'video',   text: '', textEs: '', reference: '', referenceEs: '', url: '' },
    { id: Date.now() + 1, type: 'text',    text: '', textEs: '', reference: '', referenceEs: '', url: '' },
    { id: Date.now() + 2, type: 'mcq',     text: '', textEs: '', reference: '', referenceEs: '', url: '',
      choices: [
        { text: '', correct: true  },
        { text: '', correct: false },
        { text: '', correct: false },
        { text: '', correct: false },
      ],
    },
  ]

  // ── Published forms ──
  const publishedForms = useState<any[]>('publishedForms', () => [])

  const filteredPublishedForms = computed(() =>
    publishedForms.value.filter((form) => {
      if (form.status === 'Draft') return false
      const search = historySearchQuery.value.trim().toLocaleLowerCase()
      const matchesSearch = !search || String(form.title || '').toLocaleLowerCase().includes(search)
      const isActive = form.status === 'Active'
      const matchesPublished = historyStatusSelection.value.includes('published') && isActive
      const matchesUnpublished = historyStatusSelection.value.includes('unpublished') && !isActive
      const matchesStatus = matchesPublished || matchesUnpublished

      const matchesFrom =
        !historyStartFrom.value ||
        !form.startDate ||
        form.startDate >= historyStartFrom.value

      const matchesTo =
        !historyStartTo.value ||
        !form.startDate ||
        form.startDate <= historyStartTo.value

      return matchesSearch && matchesStatus && matchesFrom && matchesTo
    })
  )

  const loadPublishedForms = async () => {
    if (!classId.value) {
      publishedForms.value = []
      return
    }

    try {
      const forms = await callFormApi<any[]>('GET', {
        action: 'listForms',
      })
      publishedForms.value = (forms ?? []).map(mapApiFormToUi)
    } catch (error) {
      console.error('Failed to load forms', error)
    }
  }

  watch(
    classId,
    async () => {
      publishedForms.value = []
      selectedFormDetails.value = null
      editingFormId.value = null
      draftFormId.value = null
      await loadPublishedForms()
    },
    { immediate: true }
  )

  // ── Drag-and-drop for question reorder ──
  const draggedIdx = useState<number | null>('draggedIdx', () => null)

  const dragStart = (e: DragEvent, index: number) => {
    draggedIdx.value = index
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  const onDrop = (_e: DragEvent, index: number) => {
    if (draggedIdx.value === null) return
    const dragged = questions.value[draggedIdx.value]
    questions.value.splice(draggedIdx.value, 1)
    questions.value.splice(index, 0, dragged)
    draggedIdx.value = null
  }

  // ── CRUD ──
  const addQuestion = (type: string) => {
    const q: any = { id: Date.now(), type, text: '', textEs: '', reference: '', referenceEs: '', url: '' }
    if (type === 'mcq') {
      q.choices = [
        { text: '', correct: true  },
        { text: '', correct: false },
        { text: '', correct: false },
        { text: '', correct: false },
      ]
    }
    questions.value.push(q)
  }

  const syncFormQuestions = async (formId: number, existingQuestions: any[] = []) => {
    const existingIds = new Set<number>(
      existingQuestions
        .map((question: any) => Number(question.id))
        .filter((id: number) => Number.isInteger(id) && id > 0)
    )

    for (let index = 0; index < questions.value.length; index++) {
      const question = questions.value[index]
      const id = Number(question.id)
      const payload = {
        order: index,
        questionType: question.type,
        questionText: toApiQuestionText(question, formTitle.value),
        questionOptions: buildQuestionOptions(question),
      }

      if (Number.isInteger(id) && existingIds.has(id)) {
        await callFormApi('PUT', {}, { action: 'updateComponent', id, ...payload })
        existingIds.delete(id)
      } else {
        const response = await callFormApi<any>('POST', {}, {
          action: 'createComponent',
          form: formId,
          ...payload,
        })
        if (response?.data?.id) {
          question.id = Number(response.data.id)
        }
      }
    }

    for (const id of existingIds) {
      await callFormApi('DELETE', {}, { action: 'deleteComponent', id })
    }
  }

  let draftSavePromise: Promise<void> | null = null
  let draftSaveQueued = false

  const draftSnapshot = () => JSON.stringify([formTitle.value, formStartDate.value, formEndDate.value,
    questions.value.map(({ id, ...content }) => content)])
  const initialDraft = useState('initialDraftSnapshot', () => '')
  const hasUnsavedDraft = computed(() => builderSubTab.value === 'creation' && !editingFormId.value && initialDraft.value !== draftSnapshot())
  const startNewForm = () => {
    editingFormId.value = null
    draftFormId.value = null
    draftSaveStatus.value = 'idle'
    formTitle.value = ''
    formStartDate.value = minimumScheduleDate()
    formEndDate.value = formStartDate.value
    questions.value = defaultQuestions()
    initialDraft.value = draftSnapshot()
    builderSubTab.value = 'creation'
  }

  const performDraftSave = async () => {
    if (editingFormId.value || builderSubTab.value !== 'creation') return

    if (!hasUnsavedDraft.value) return
    const savingSnapshot = draftSnapshot()
    draftSaveStatus.value = 'saving'
    try {
      const dateError = getScheduleDateError()
      if (dateError) throw new Error(dateError)

      const payload = {
        startDate: formStartDate.value,
        endDate: formEndDate.value || null,
        published: false,
        title: formTitle.value.trim() || 'Untitled Draft',
      }
      const response = draftFormId.value
        ? await callFormApi<any>('PUT', {}, {
            action: 'updateForm',
            id: draftFormId.value,
            ...payload,
          })
        : await callFormApi<any>('POST', {}, {
            action: 'createForm',
            ...payload,
          })
      const draft = response?.data ?? response

      if (!draft?.id) {
        throw new Error('Draft could not be saved')
      }

      draftFormId.value = Number(draft.id)
      const forms = await callFormApi<any[]>('GET', { action: 'listForms' })
      const existingDraft = (forms ?? []).find((form) => Number(form.id) === draftFormId.value)
      await syncFormQuestions(draftFormId.value, existingDraft?.questions ?? [])
      initialDraft.value = savingSnapshot
      draftSaveStatus.value = 'saved'
      await loadPublishedForms()
    } catch (error) {
      draftSaveStatus.value = 'error'
      throw error
    }
  }

  const saveDraft = () => {
    if (draftSavePromise) {
      draftSaveQueued = true
      return draftSavePromise
    }

    draftSavePromise = (async () => {
      do {
        draftSaveQueued = false
        await performDraftSave()
      } while (draftSaveQueued)
    })().finally(() => {
      draftSavePromise = null
    })
    return draftSavePromise
  }

  const publishForm = async () => {
    if (isPublishingForm.value) return
    if (!formTitle.value)       { alert('Please enter a title!');           return }
    const dateError = getScheduleDateError()
    if (dateError) {
      alert(dateError)
      return
    }

    if (editingFormId.value) {
      const existingForm = publishedForms.value.find((form) => Number(form.id) === Number(editingFormId.value))
      const originalStartDate = existingForm?.startDate || ''
      const originalEndDate = existingForm?.endDate || ''
      const hasChanges = !existingForm ||
        formTitle.value.trim() !== existingForm.title ||
        formStartDate.value !== originalStartDate ||
        formEndDate.value !== originalEndDate ||
        JSON.stringify(questions.value) !== JSON.stringify(existingForm.questions)

      if (!hasChanges) {
        editingFormId.value = null
        builderSubTab.value = 'history'
        return
      }

      if (!window.confirm('Publish these changes to the edited form? Students will see the updated version.')) {
        return
      }
    }

    isPublishingForm.value = true
    try {
      if (editingFormId.value) {
        await callFormApi('PUT', {}, {
          action: 'updateForm',
          id: editingFormId.value,
          startDate: formStartDate.value,
          endDate: formEndDate.value || null,
          published: true,
          title: formTitle.value,
        })

        const existingForm = publishedForms.value.find((form) => Number(form.id) === Number(editingFormId.value))
        await syncFormQuestions(editingFormId.value, existingForm?.questions ?? [])
        await loadPublishedForms()
        editingFormId.value = null
        builderSubTab.value = 'history'
        alert('Form updated successfully')
        return
      }

      await saveDraft()
      const draftId = draftFormId.value
      if (!draftId) throw new Error('Draft could not be found after saving')

      await callFormApi('PUT', {}, {
        action: 'updateForm',
        id: draftId,
        startDate: formStartDate.value,
        endDate: formEndDate.value || null,
        published: true,
        title: formTitle.value,
      })
      editingFormId.value = draftId
      draftFormId.value = null
      await loadPublishedForms()
      builderSubTab.value = 'history'
      alert('Form published successfully')
    } catch (error) {
      console.error('Failed to publish form', error)
      alert('Failed to publish form. Please try again.')
    } finally {
      isPublishingForm.value = false
    }
  }

  const editPublishedForm = (form: any) => {
    formTitle.value     = form.title
    formStartDate.value = form.startDate || formStartDate.value
    formEndDate.value   = form.endDate || ''
    questions.value     = JSON.parse(JSON.stringify(form.questions))
    editingFormId.value = form.status === 'Draft' ? null : form.id
    draftFormId.value = form.status === 'Draft' ? form.id : null
    initialDraft.value = draftSnapshot()
    draftSaveStatus.value = 'idle'
    builderSubTab.value = 'creation'
    navigateTo({ path: '/coach/builder', query: { class: classId.value } })
  }

  const deletePublishedForm = async () => {
    const formId = editingFormId.value ?? draftFormId.value
    if (formId === null) return
    if (!window.confirm('Are you sure you want to delete this form?')) return

    try {
      await callFormApi('DELETE', {}, {
        action: 'deleteForm',
        id: formId,
      })

      publishedForms.value = publishedForms.value.filter((form) => Number(form.id) !== formId)
      editingFormId.value = null
      draftFormId.value = null
      formTitle.value = ''
      questions.value = defaultQuestions()
      builderSubTab.value = 'history'
    } catch (error) {
      console.error('Failed to delete form', error)
      alert('Failed to delete form. Please try again.')
    }
  }

  const toggleFormPublish = async (form: any) => {
    const published = form.status !== 'Active'
    try {
      await callFormApi('PUT', {}, { action: 'updateForm', id: form.id, published })
      form.status = published ? 'Active' : 'Unpublished'
    } catch (error: any) {
      alert(error?.data?.statusMessage || 'Could not change the form publication status')
    }
  }

  const viewFormDetails = (form: any) => {
    selectedFormDetails.value = form
  }

  // ── Students / Progress ──
  const students = useState<any[]>('coachStudents', () => [])

  const loadStudents = async () => {
    if (!classId.value) {
      students.value = []
      return
    }

    const classStudents = await $fetch<Array<{ id: number; name: string; exp: number }>>(
      '/api/student',
      {
        method: 'GET',
        query: { classId: classId.value },
      }
    )

    students.value = classStudents.map((student) => ({
      ...student,
      initials: student.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join(''),
      streak: 0,
      lastActive: '',
    }))
  }

  watch(
    classId,
    async () => {
      students.value = []

      try {
        await loadStudents()
      } catch (error) {
        console.error('Failed to load class students', error)
      }
    },
    { immediate: true }
  )

  const searchStudent = useState('searchStudent', () => '')
  const sortStudent   = useState('sortStudent',   () => 'xp')

  const filteredAndSortedStudents = computed(() => {
    let res = students.value
    if (searchStudent.value) {
      const q = searchStudent.value.toLowerCase()
      res = res.filter(s => s.name.toLowerCase().includes(q))
    }
    return [...res].sort((a, b) => {
      if (sortStudent.value === 'xp') return b.exp - a.exp
      if (sortStudent.value === 'streak')  return b.streak  - a.streak
      if (sortStudent.value === 'name')    return a.name.localeCompare(b.name)
      return 0
    })
  })

  // ── Announcements ──
  const announcementSubTab = useState<'creation' | 'history'>('announcementSubTab', () => 'creation')

  const announcements = useState<any[]>('announcements', () => [
    { id: 1, title: 'Summer Reading Challenge!', content: 'Log 20 books this month to win a Super Sage badge!', icon: '🌟', startDate: '2026-03-01', endDate: '2026-03-31', weekStart: '2026-03-02', day: 'Monday'    },
    { id: 2, title: 'New Badges Available',       content: 'Check the shop for new limited edition themes.',     icon: '🎉', startDate: '2026-03-05', endDate: '',           weekStart: '2026-03-02', day: 'Thursday'  },
    { id: 3, title: 'Friday Game Night',          content: 'Join us in the library for board games and snacks!', icon: '🎲', startDate: '2026-03-06', endDate: '',           weekStart: '2026-03-02', day: 'Friday'    },
    { id: 4, title: 'Week 10 Progress',           content: 'You are doing amazing! Keep up the streak.',         icon: '📈', startDate: '2026-03-09', endDate: '',           weekStart: '2026-03-09', day: 'Monday'    },
    { id: 5, title: 'Author Visit',               content: 'Virtual session this Wednesday at 10 AM.',           icon: '✍️', startDate: '2026-03-11', endDate: '',           weekStart: '2026-03-09', day: 'Wednesday' },
  ])

  const newAnnouncement = useState<any>('newAnnouncement', () => ({
    title: '', content: '', icon: '🌟',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '', weekStart: monStr, day: 'Monday',
  }))

  const announcementFilterWeek = useState('announcementFilterWeek', () => monStr)

  const filteredAnnouncements = computed(() =>
    announcements.value.filter(a =>
      !announcementFilterWeek.value || a.weekStart === announcementFilterWeek.value
    )
  )

  const isAnnouncementActive = (ann: any): boolean => {
    const now = new Date().toISOString().split('T')[0]
    if(!now) return false // in case of invalid date
    if (ann.startDate > now) return false
    if (ann.endDate && ann.endDate < now) return false
    return true
  }

  const addAnnouncement = () => {
    const na = newAnnouncement.value
    if (!na.title || !na.content) { alert('Please fill in title and message!'); return }
    announcements.value.push({ id: Date.now(), ...JSON.parse(JSON.stringify(na)) })
    newAnnouncement.value = {
      title: '', content: '', icon: '🌟',
      startDate: new Date().toISOString().split('T')[0],
      endDate: '', weekStart: monStr, day: 'Monday',
    }
  }

  const deleteAnnouncement = (id: number) => {
    announcements.value = announcements.value.filter((a: any) => a.id !== id)
  }

  return {
    // builder
    builderSubTab, formTitle, editingFormId, draftFormId, isPublishingForm, draftSaveStatus, questions, minimumScheduleDate,
    formStartDate, formEndDate, historyStatusSelection, historyStartFrom, historyStartTo, historySearchQuery, toggleHistoryStatus,
    formatDate, defaultQuestions, startNewForm, hasUnsavedDraft,
    publishedForms, filteredPublishedForms,
    selectedFormDetails, viewFormDetails,
    draggedIdx, dragStart, onDrop,
    addQuestion, publishForm, saveDraft, editPublishedForm, deletePublishedForm, toggleFormPublish,
    loadPublishedForms,
    // progress
    students, searchStudent, sortStudent, filteredAndSortedStudents,
    // announcements
    announcementSubTab, announcements, newAnnouncement,
    announcementFilterWeek, filteredAnnouncements,
    isAnnouncementActive, addAnnouncement, deleteAnnouncement,
  }
}
