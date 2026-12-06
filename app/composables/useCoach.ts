// composables/useCoach.ts
// Place this at: app/composables/useCoach.ts
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'

dayjs.extend(utc)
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
    const parsed = parseLocalDate(value)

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
      weekStart: parseDateToYmd(form.weekStart || form.startDate || ''),
      startDate: parseDateToYmd(form.startDate || ''),
      endDate: parseDateToYmd(form.endDate || ''),
      formGroup: Number(form.formGroup),
      formGroupStartDate: parseDateToYmd(form.formGroupStartDate || form.weekStart || ''),
      formGroupEndDate: parseDateToYmd(form.formGroupEndDate || ''),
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
        choices: Array.isArray(question.questionOptions?.choices) ? question.questionOptions.choices : question.choices,
      })),
    }
  }

  // ── Builder state ──
  const builderSubTab  = useState<'history' | 'creation'>('builderSubTab', () => 'history')
  const formTitle      = useState('formTitle', () => '')
  const editingFormId  = useState<number | null>('editingFormId', () => null)
  const draftFormId    = useState<number | null>('draftFormId', () => null)
  const formGroupId    = useState<number | null>('builderFormGroupId', () => null)
  const draftSaveStatus = useState<'idle' | 'saving' | 'saved' | 'error'>('draftSaveStatus', () => 'idle')
  const questions      = useState<any[]>('questions', () => [])

  // Date range — default to the current week
  const todayDate = new Date()
  const dayOff = (todayDate.getDay() + 6) % 7
  const mon = new Date(todayDate)
  mon.setDate(todayDate.getDate() - dayOff)
  const monStr = formatYmdLocal(mon)
  const sun = new Date(mon)
  sun.setDate(mon.getDate() + 6)
  const todayStr = formatYmdLocal(todayDate)
  const minimumScheduleDate = () => formatYmdLocal(new Date())

  const formStartDate    = useState('formStartDate', () => todayStr)
  const formEndDate      = useState('formEndDate', () => formatYmdLocal(sun))
  const formGroupStartDate = useState('formGroupStartDate', () => todayStr)
  const formGroupEndDate = useState('formGroupEndDate', () => formatYmdLocal(sun))
  const historyWeekStart = useState('historyWeekStart', () => '')
  const historyStatusSelection = useState<Array<'published' | 'unpublished'>>('historyStatusSelection', () => ['published', 'unpublished'])
  const historyGroupStartDate = useState('historyGroupStartDate', () => '')
  const historyGroupEndDate = useState('historyGroupEndDate', () => '')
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
    if (!parseLocalDate(formEndDate.value)) return 'Please select a valid form end date'
    if (!parseLocalDate(formGroupStartDate.value)) return 'Please select a valid weekly start date'
    if (!parseLocalDate(formGroupEndDate.value)) return 'Please select a valid weekly end date'
    if (formEndDate.value < formStartDate.value) return 'The form end date must be on or after the form start date'
    if (formGroupEndDate.value < formGroupStartDate.value) return 'The weekly end date must be on or after the weekly start date'

    const formId = editingFormId.value ?? draftFormId.value
    const existingForm = publishedForms.value.find((form) => Number(form.id) === Number(formId))
    const scheduleDates = [
      { label: 'Form start date', value: formStartDate.value, original: existingForm?.startDate },
      { label: 'Form end date', value: formEndDate.value, original: existingForm?.endDate },
      { label: 'Weekly start date', value: formGroupStartDate.value, original: existingForm?.formGroupStartDate },
      { label: 'Weekly end date', value: formGroupEndDate.value, original: existingForm?.formGroupEndDate },
    ]

    for (const date of scheduleDates) {
      if (date.value < minimumScheduleDate() && date.value !== date.original) {
        return `${date.label} cannot be in the past`
      }
    }

    return ''
  }

  // ── Helpers ──
  const getLastMonday = (dateStr: string) => {
    const d = parseLocalDate(dateStr)
    if (!d) return ''

    const day = d.getDay()
    const diffToMonday = day === 0 ? -6 : 1 - day

    const monday = new Date(d)
    monday.setDate(d.getDate() + diffToMonday)

    return formatYmdLocal(monday)
  }

  const getWeekEnd = (dateStr: string) => {
    const date = parseLocalDate(dateStr)
    if (!date) return ''

    date.setDate(date.getDate() + 6)
    return formatYmdLocal(date)
  }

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
      const search = historySearchQuery.value.trim().toLocaleLowerCase()
      const matchesSearch = !search || String(form.title || '').toLocaleLowerCase().includes(search)
      const isActive = form.status === 'Active'
      const matchesPublished = historyStatusSelection.value.includes('published') && isActive
      const matchesUnpublished = historyStatusSelection.value.includes('unpublished') && !isActive
      const matchesStatus = matchesPublished || matchesUnpublished

      const matchesGroupStart =
        !historyGroupStartDate.value ||
        !form.weekStart ||
        form.weekStart >= historyGroupStartDate.value

      const matchesGroupEnd =
        !historyGroupEndDate.value ||
        !form.weekStart ||
        form.weekStart <= historyGroupEndDate.value

      return matchesSearch && matchesStatus && matchesGroupStart && matchesGroupEnd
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
        weeklyDate: historyWeekStart.value || undefined,
      })
      publishedForms.value = (forms ?? []).map(mapApiFormToUi)
    } catch (error) {
      console.error('Failed to load forms', error)
    }
  }

  const syncGroupRangeFromWeeklyDate = async () => {
    if (!classId.value) {
      historyGroupStartDate.value = ''
      historyGroupEndDate.value = ''
      return
    }

    if (!historyWeekStart.value) {
      historyGroupStartDate.value = ''
      historyGroupEndDate.value = ''
      return
    }

    const fallbackWeekStart = getLastMonday(historyWeekStart.value)
    const fallbackWeekEnd = dayjs.utc(fallbackWeekStart).add(6, 'day').format('YYYY-MM-DD')

    try {
      const result = await callFormApi<{
        found: boolean
        startDate: string | null
        endDate: string | null
      }>('GET', {
        action: 'resolveFormGroupRangeByDate',
        weeklyDate: historyWeekStart.value,
      })

      if (!result?.found) {
        historyGroupStartDate.value = fallbackWeekStart
        historyGroupEndDate.value = fallbackWeekEnd
        return
      }

      historyGroupStartDate.value = parseDateToYmd(result.startDate || '')
      historyGroupEndDate.value = parseDateToYmd(result.endDate || '') || fallbackWeekEnd
    } catch (error) {
      console.error('Failed to resolve form group range', error)
      historyGroupStartDate.value = fallbackWeekStart
      historyGroupEndDate.value = fallbackWeekEnd
    }
  }

  watch(
    [historyWeekStart, classId],
    async () => {
      publishedForms.value = []
      selectedFormDetails.value = null
      editingFormId.value = null
      draftFormId.value = null
      formGroupId.value = null
      await syncGroupRangeFromWeeklyDate()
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

  const getOrCreateFormGroup = async () => {
    if (!parseLocalDate(formGroupStartDate.value) || !parseLocalDate(formGroupEndDate.value)) {
      throw new Error('Please select valid weekly start and end dates')
    }
    if (formGroupEndDate.value < formGroupStartDate.value) {
      throw new Error('The weekly end date must be on or after the weekly start date')
    }

    if (formGroupId.value) {
      await callFormApi('PUT', {}, {
        action: 'updateFormGroup',
        id: formGroupId.value,
        startDate: formGroupStartDate.value,
        endDate: formGroupEndDate.value,
      })
      return formGroupId.value
    }

    const groups = await callFormApi<any[]>('GET', { action: 'listFormGroups' })
    const existingGroup = (groups ?? []).find((group) =>
      parseDateToYmd(group.startDate || '') === formGroupStartDate.value &&
      parseDateToYmd(group.endDate || '') === formGroupEndDate.value
    )

    if (existingGroup) {
      formGroupId.value = Number(existingGroup.id)
      return formGroupId.value
    }

    const response = await callFormApi<any>('POST', {}, {
      action: 'createFormGroup',
      startDate: formGroupStartDate.value,
      endDate: formGroupEndDate.value,
    })
    const createdGroup = response?.data ?? response
    if (!createdGroup?.id) throw new Error('Weekly form group could not be created')

    formGroupId.value = Number(createdGroup.id)
    return formGroupId.value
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

  const performDraftSave = async () => {
    if (editingFormId.value || builderSubTab.value !== 'creation') return

    draftSaveStatus.value = 'saving'
    try {
      const dateError = getScheduleDateError()
      if (dateError) throw new Error(dateError)

      const groupId = await getOrCreateFormGroup()
      const payload = {
        startDate: formStartDate.value,
        endDate: formEndDate.value,
        formGroup: groupId,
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
    if (!formTitle.value)       { alert('Please enter a title!');           return }
    const dateError = getScheduleDateError()
    if (dateError) {
      alert(dateError)
      return
    }

    try {
      if (editingFormId.value) {
        if (!window.confirm('Publish these changes to the edited form? Students will see the updated version.')) {
          return
        }

        await callFormApi('PUT', {}, {
          action: 'updateForm',
          id: editingFormId.value,
          formGroup: await getOrCreateFormGroup(),
          startDate: formStartDate.value,
          endDate: formEndDate.value,
          published: true,
          title: formTitle.value,
        })

        const existingForm = publishedForms.value.find((form) => Number(form.id) === Number(editingFormId.value))
        const existingComponentIds = new Set<number>(
          (existingForm?.questions ?? [])
            .map((question: any) => Number(question.id))
            .filter((questionId: number) => Number.isInteger(questionId) && questionId > 0)
        )

        for (let index = 0; index < questions.value.length; index++) {
          const question = questions.value[index]
          const numericQuestionId = Number(question.id)
          const isExistingComponent = Number.isInteger(numericQuestionId) && existingComponentIds.has(numericQuestionId)

          if (isExistingComponent) {
            await callFormApi('PUT', {}, {
              action: 'updateComponent',
              id: numericQuestionId,
              order: index,
              questionType: question.type,
              questionText: toApiQuestionText(question, formTitle.value),
              questionOptions: buildQuestionOptions(question),
            })

            existingComponentIds.delete(numericQuestionId)
          } else {
            await callFormApi('POST', {}, {
              action: 'createComponent',
              form: editingFormId.value,
              order: index,
              questionType: question.type,
              questionText: toApiQuestionText(question, formTitle.value),
              questionOptions: buildQuestionOptions(question),
            })
          }
        }

        for (const removedId of existingComponentIds) {
          await callFormApi('DELETE', {}, {
            action: 'deleteComponent',
            id: removedId,
          })
        }

        await loadPublishedForms()
        editingFormId.value = null
        builderSubTab.value = 'history'
        alert('Form updated successfully')
        return
      }

      if (draftFormId.value) {
        await saveDraft()
        const draftId = draftFormId.value
        const forms = await callFormApi<any[]>('GET', { action: 'listForms' })
        const existingDraft = (forms ?? []).find((form) => Number(form.id) === draftId)

        await callFormApi('PUT', {}, {
          action: 'updateForm',
          id: draftId,
          formGroup: await getOrCreateFormGroup(),
          startDate: formStartDate.value,
          endDate: formEndDate.value,
          published: true,
          title: formTitle.value,
        })
        await syncFormQuestions(draftId, existingDraft?.questions ?? [])
        await loadPublishedForms()
        draftFormId.value = null
        builderSubTab.value = 'history'
        alert('Form published successfully')
        return
      }

      const groupId = await getOrCreateFormGroup()
      const createdFormResponse = await callFormApi<any>('POST', {}, {
        action: 'createForm',
        formGroup: groupId,
        startDate: formStartDate.value,
        endDate: formEndDate.value,
        published: true,
        title: formTitle.value,
      })

      const createdForm = createdFormResponse?.data

      if (!createdForm?.id) {
        throw new Error('Form creation did not return an ID')
      }

      await syncFormQuestions(Number(createdForm.id))
      await loadPublishedForms()
      builderSubTab.value = 'history'
      alert('Form published successfully')
    } catch (error) {
      console.error('Failed to publish form', error)
      alert('Failed to publish form. Please try again.')
    }
  }

  const editPublishedForm = (form: any) => {
    formTitle.value     = form.title
    formStartDate.value = form.startDate || form.weekStart || formStartDate.value
    formEndDate.value   = form.endDate || form.startDate || form.weekStart || formStartDate.value
    formGroupId.value = Number(form.formGroup) || null
    formGroupStartDate.value = form.formGroupStartDate || form.weekStart || formGroupStartDate.value
    formGroupEndDate.value = form.formGroupEndDate || getWeekEnd(formGroupStartDate.value) || formGroupEndDate.value
    questions.value     = JSON.parse(JSON.stringify(form.questions))
    editingFormId.value = form.status === 'Active' ? form.id : null
    draftFormId.value = form.status === 'Active' ? null : form.id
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
// "unpublished" = "nonactive"  b
// a form being "published" is measured with True and False - boolean value
    form.status = form.status === 'Active' ? 'Unpublished' : 'Active'
    const newStatus = form.status === 'Active' ? true : false

    await callFormApi('PUT', {}, {
      action: 'updateForm',
      id: form.id,
      published: newStatus,
    })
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
    builderSubTab, formTitle, editingFormId, draftFormId, formGroupId, draftSaveStatus, questions, minimumScheduleDate,
    formStartDate, formEndDate, formGroupStartDate, formGroupEndDate, historyWeekStart, historyStatusSelection, historyGroupStartDate, historyGroupEndDate, historySearchQuery, toggleHistoryStatus, getLastMonday,
    formatDate, defaultQuestions,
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
