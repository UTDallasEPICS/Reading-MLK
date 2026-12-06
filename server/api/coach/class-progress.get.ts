import { prisma } from '../../utils/prisma'
import { getQuery } from 'h3'
import { requireClassAccess } from '../../utils/require-session'

/// Standardizes a UTC date into YYYY-MM-DD string
const formatYmdUtc = (date: Date) => {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Formats a UTC date for friendly frontend display (e.g., Nov 4, 2024)
const formatDisplayDateUtc = (date: Date) => {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

// Safely parses YYYY-MM-DD from user input
const parseLocalDate = (dateString: string) => {
  const parts = dateString.split('-')
  if (parts.length !== 3) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date format' })
  }
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
}

// Calculates start and end Date objects for a given week. 
// Resolves dates from Monday to Sunday.
const getWeekBoundsDates = (dateString: string) => {
  const weekParts = /^(\d{4})-W(\d{2})$/.exec(dateString)
  if (weekParts) {
    const year = Number(weekParts[1])
    const week = Number(weekParts[2])
    const jan4 = new Date(Date.UTC(year, 0, 4))
    const jan4IsoDay = jan4.getUTCDay() || 7
    const mondayDate = new Date(Date.UTC(year, 0, 4 - jan4IsoDay + 1 + (week - 1) * 7))
    const weekThursday = new Date(mondayDate)
    weekThursday.setUTCDate(mondayDate.getUTCDate() + 3)

    if (week < 1 || week > 53 || weekThursday.getUTCFullYear() !== year) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid week format' })
    }

    return {
      mondayDate,
      sundayDate: new Date(mondayDate.getTime() + 7 * 24 * 60 * 60 * 1000 - 1),
    }
  }

  const date = parseLocalDate(dateString)
  const day = date.getDay()
  const diffToMonday = day === 0 ? -6 : 1 - day

  const monday = new Date(date)
  monday.setDate(date.getDate() + diffToMonday)

  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)

  const mondayYmd = formatYmdUtc(monday)
  const sundayYmd = formatYmdUtc(sunday)

  return {
    mondayDate: new Date(`${mondayYmd}T00:00:00.000Z`),
    sundayDate: new Date(`${sundayYmd}T23:59:59.999Z`)
  }
}

const getWeekMondayUtc = (date: Date) => {
  const mondayDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const isoDay = mondayDate.getUTCDay() || 7
  mondayDate.setUTCDate(mondayDate.getUTCDate() - isoDay + 1)
  return mondayDate
}

const getWeekOption = (date: Date) => {
  const mondayDate = getWeekMondayUtc(date)
  const thursdayDate = new Date(mondayDate)
  thursdayDate.setUTCDate(thursdayDate.getUTCDate() + 3)
  const weekYear = thursdayDate.getUTCFullYear()
  const jan4 = new Date(Date.UTC(weekYear, 0, 4))
  const jan4IsoDay = jan4.getUTCDay() || 7
  const firstMonday = new Date(Date.UTC(weekYear, 0, 4 - jan4IsoDay + 1))
  const week = Math.round((mondayDate.getTime() - firstMonday.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1
  const weekValue = `${weekYear}-W${String(week).padStart(2, '0')}`

  const sundayDate = new Date(mondayDate)
  sundayDate.setUTCDate(sundayDate.getUTCDate() + 6)
  const currentYear = new Date().getFullYear()
  const includeYear = mondayDate.getUTCFullYear() !== currentYear || sundayDate.getUTCFullYear() !== currentYear
  const formatDate = (value: Date) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: includeYear ? 'numeric' : undefined,
    }).format(value)

  return {
    value: weekValue,
    label: `${formatDate(mondayDate)} - ${formatDate(sundayDate)}`,
  }
}

const getFormAvailabilityFilter = (mondayDate: Date, sundayDate: Date) => ({
  OR: [
    {
      startDate: { lte: sundayDate },
      endDate: { gte: mondayDate },
    },
    {
      endDate: null,
      FormGroup: {
        startDate: { lte: sundayDate },
        OR: [{ endDate: null }, { endDate: { gte: mondayDate } }],
      },
    },
  ],
})

// HELPER: Fetches a standard list of individual completed records.
// Queries db directly without pulling extra arrays into memory.
async function getCompletedRecords(queryState: any) {
  const { classId, search, selectedDate, selectedFormIds, sortKey, sortDirection, page, pageSize } = queryState

  const where: any = {
    Form: { FormGroup: { class: classId } },
    Student: { Classes: { some: { id: classId } } },
  }

  // Apply textual search filter directly in db
  if (search) {
    where.Student = { ...where.Student, name: { contains: search } }
  }

  // Filter specific forms requested
  if (selectedFormIds.length > 0) {
    where.form = { in: selectedFormIds }
  }

  // Filter timeframe (week)
  if (selectedDate) {
    const { mondayDate, sundayDate } = getWeekBoundsDates(selectedDate)
    where.Form = {
      ...where.Form,
      ...getFormAvailabilityFilter(mondayDate, sundayDate),
    }
  }

  // Standard or relation-based sorting
  let orderBy: any = { submissionDate: 'desc' }
  if (sortKey && sortDirection) {
    if (sortKey === 'studentName') orderBy = { Student: { name: sortDirection } }
    else if (sortKey === 'formTitle') orderBy = { Form: { title: sortDirection } }
    else if (sortKey === 'dateCompleted') orderBy = { submissionDate: sortDirection }
    else if (sortKey === 'formGroupLabel') orderBy = { Form: { FormGroup: { startDate: sortDirection } } }
  }

  const [totalCount, submissions] = await Promise.all([
    prisma.formSubmission.count({ where }),
    prisma.formSubmission.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        Student: { select: { id: true, name: true } },
        Form: { select: { id: true, title: true, FormGroup: { select: { id: true, startDate: true } } } },
      },
    }),
  ])

  // Transform and flatten for frontend table formats
  const rows = submissions.map((submission) => {
    const groupStart = submission.Form.FormGroup.startDate
    const completedAt = submission.submissionDate
    return {
      id: submission.id,
      studentId: submission.Student.id,
      studentName: submission.Student.name,
      formGroupId: submission.Form.FormGroup.id,
      formGroupLabel: `Week of ${formatDisplayDateUtc(groupStart)}`,
      formGroupStartDate: formatYmdUtc(groupStart),
      formId: submission.Form.id,
      formTitle: submission.Form.title || `Form ${submission.Form.id}`,
      dateCompleted: formatDisplayDateUtc(completedAt),
      dateCompletedYmd: formatYmdUtc(completedAt),
    }
  })

  return { mode: 'records', rows, totalCount }
}

// HELPER: Fetches aggregated count of completions per student.
// Uses native Prisma groupBy over pulling all submissions to minimize overhead.
async function getGroupedRecords(queryState: any) {
  const { classId, search, selectedDate, selectedFormIds, sortKey, sortDirection, page, pageSize } = queryState

  const submissionWhere: any = { Form: { FormGroup: { class: classId } } }

  if (selectedDate) {
    const { mondayDate, sundayDate } = getWeekBoundsDates(selectedDate)
    submissionWhere.Form = {
      FormGroup: {
        class: classId,
      },
      ...getFormAvailabilityFilter(mondayDate, sundayDate),
    }
  }

  if (selectedFormIds.length > 0) {
    submissionWhere.form = { in: selectedFormIds }
  }

  // Aggregation query: count ids and find max submission date
  const grouped = await prisma.formSubmission.groupBy({
    by: ['student'],
    where: {
      ...submissionWhere,
      Student: {
        Classes: { some: { id: classId } },
        ...(search ? { name: { contains: search } } : {}),
      },
    },
    _count: { id: true },
    _max: { submissionDate: true },
  })

  // Map back to students for naming context
  const studentIds = grouped.map((g) => g.student)
  const students = await prisma.student.findMany({
    where: { id: { in: studentIds } },
    select: { id: true, name: true }
  })
  const studentNameMap = new Map(students.map((s) => [s.id, s.name]))

  const rows = grouped.map((g) => {
    const date = g._max.submissionDate!
    return {
      studentId: g.student,
      studentName: studentNameMap.get(g.student) || 'Unknown',
      formsCompleted: g._count.id,
      lastSubmitted: formatDisplayDateUtc(date),
      lastSubmittedYmd: formatYmdUtc(date),
    }
  })

  // Sorting Grouped Arrays
  if (sortKey && sortDirection) {
    rows.sort((a, b) => {
      let comparison = 0
      if (sortKey === 'studentName') comparison = a.studentName.localeCompare(b.studentName)
      else if (sortKey === 'formsCompleted') comparison = a.formsCompleted - b.formsCompleted
      else if (sortKey === 'lastSubmitted') comparison = a.lastSubmittedYmd.localeCompare(b.lastSubmittedYmd)
      return sortDirection === 'asc' ? comparison : -comparison
    })
  } else {
    // Default sorting logic prioritizes studentName
    rows.sort((a, b) => a.studentName.localeCompare(b.studentName))
  }

  const totalCount = rows.length
  return { mode: 'grouped', rows: rows.slice((page - 1) * pageSize, page * pageSize), totalCount }
}

// HELPER: Evaluates expected forms against submitted forms to find what is missing.
async function getMissingRecords(queryState: any) {
  const { classId, search, selectedDate, selectedFormIds, sortKey, sortDirection, page, pageSize } = queryState

  const weekBounds = selectedDate ? getWeekBoundsDates(selectedDate) : null
  const expectedForms = await prisma.form.findMany({
    where: {
      FormGroup: {
        class: classId,
      },
      ...(weekBounds
        ? getFormAvailabilityFilter(weekBounds.mondayDate, weekBounds.sundayDate)
        : {}),
      ...(selectedFormIds.length > 0 ? { id: { in: selectedFormIds } } : {}),
    },
    select: { id: true, title: true }
  })

  if (expectedForms.length === 0) {
    return { mode: 'missing', rows: [], totalCount: 0 }
  }

  const expectedFormIds = expectedForms.map((f) => f.id)

  const studentWhere: any = { Classes: { some: { id: classId } } }
  if (search) {
    studentWhere.name = { contains: search }
  }

  // Retrieve student data with only relevant form submissions attached
  const students = await prisma.student.findMany({
    where: studentWhere,
    select: {
      id: true,
      name: true,
      Submissions: {
        where: { form: { in: expectedFormIds } },
        select: { form: true, submissionDate: true },
        orderBy: { submissionDate: 'desc' }
      }
    }
  })

  const rows = []

  // Calculate which explicit forms failed to appear
  for (const student of students) {
    const submittedFormIds = new Set(student.Submissions.map((s) => s.form))
    const missingForms = expectedForms.filter((f) => !submittedFormIds.has(f.id)).map((f) => f.title || `Form ${f.id}`)

    if (missingForms.length > 0) {
      const lastSub = student.Submissions[0]?.submissionDate
      rows.push({
        studentId: student.id,
        studentName: student.name,
        missingFormsCount: missingForms.length,
        missingForms,
        lastSubmitted: lastSub ? formatDisplayDateUtc(lastSub) : '',
        lastSubmittedYmd: lastSub ? formatYmdUtc(lastSub) : '',
      })
    }
  }

  // Missing array sort logic
  if (sortKey && sortDirection) {
    rows.sort((a, b) => {
      let comparison = 0
      if (sortKey === 'studentName') comparison = a.studentName.localeCompare(b.studentName)
      else if (sortKey === 'missingFormsCount') comparison = a.missingFormsCount - b.missingFormsCount
      else if (sortKey === 'lastSubmitted') comparison = a.lastSubmittedYmd.localeCompare(b.lastSubmittedYmd)
      return sortDirection === 'asc' ? comparison : -comparison
    })
  } else {
    // Default sorting logic prioritizes studentName
    rows.sort((a, b) => a.studentName.localeCompare(b.studentName))
  }

  const totalCount = rows.length
  return { mode: 'missing', rows: rows.slice((page - 1) * pageSize, page * pageSize), totalCount }
}

export default defineEventHandler(async (event) => {
  // Parse Filters and Configs from Frontend
  const query = getQuery(event)
  const classToken = typeof query.classId === 'string' ? query.classId.trim() : ''

  if (!classToken) {
    throw createError({ statusCode: 400, statusMessage: 'classId is required' })
  }

  const { classId } = await requireClassAccess(event, classToken)
  if (query.mode === 'weeks') {
    const forms = await prisma.form.findMany({
      where: {
        FormGroup: { class: classId },
      },
      select: {
        startDate: true,
        endDate: true,
        FormGroup: {
          select: { startDate: true, endDate: true },
        },
      },
    })
    const weekOptions = new Map<string, { value: string; label: string }>()
    const now = new Date()
    for (const form of forms) {
      const startDate = form.endDate ? form.startDate : form.FormGroup.startDate
      const endDate = form.endDate ?? form.FormGroup.endDate ?? (startDate > now ? startDate : now)
      const firstMonday = getWeekMondayUtc(startDate)
      const lastMonday = getWeekMondayUtc(endDate)

      for (
        let monday = firstMonday;
        monday <= lastMonday;
        monday = new Date(monday.getTime() + 7 * 24 * 60 * 60 * 1000)
      ) {
        const option = getWeekOption(monday)
        weekOptions.set(option.value, option)
      }
    }

    return {
      weeks: Array.from(weekOptions.values()).sort((a, b) => a.value.localeCompare(b.value)),
    }
  }

  if (query.mode === 'weekForms') {
    const selectedDate = typeof query.date === 'string' ? query.date.trim() : ''
    const weekBounds = selectedDate ? getWeekBoundsDates(selectedDate) : null
    const forms = await prisma.form.findMany({
      where: {
        FormGroup: { class: classId },
        ...(weekBounds
          ? getFormAvailabilityFilter(weekBounds.mondayDate, weekBounds.sundayDate)
          : {}),
      },
      select: { id: true, title: true },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
    })

    return {
      forms: forms.map((form) => ({
        id: form.id,
        title: form.title || `Form ${form.id}`,
      })),
    }
  }

  const mode = query.mode === 'missing' ? 'missing' : 'completed'
  const selectedDate = typeof query.date === 'string' && query.date.trim() ? query.date.trim() : ''
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : ''
  const groupByStudent = query.groupByStudent === 'true'
  const sortKey = typeof query.sortKey === 'string' && query.sortKey.trim() ? query.sortKey.trim() : null
  const sortDirection = query.sortDirection === 'asc' || query.sortDirection === 'desc' ? query.sortDirection : null
  const page = typeof query.page === 'string' && !Number.isNaN(Number(query.page)) ? Math.max(1, Number(query.page)) : 1
  const pageSize = typeof query.pageSize === 'string' && !Number.isNaN(Number(query.pageSize)) ? Math.max(1, Number(query.pageSize)) : 10

  let selectedFormIds: number[] = []
  if (typeof query.formIds === 'string' && query.formIds.trim()) {
    selectedFormIds = query.formIds.split(',').map((value) => Number(value.trim())).filter((value) => Number.isInteger(value))
  }

  const queryState = { classId, search, selectedDate, selectedFormIds, sortKey, sortDirection, page, pageSize }

  // Process Requests to Appropriate Flow
  let result
  if (mode === 'missing') {
    result = await getMissingRecords(queryState)
  } else if (groupByStudent) {
    result = await getGroupedRecords(queryState)
  } else {
    result = await getCompletedRecords(queryState)
  }

  return {
    ...result,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(result.totalCount / pageSize)),
  }
})
