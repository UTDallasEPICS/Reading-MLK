import { Prisma } from '~~/prisma/generated/client'
import { prisma } from '~~/server/utils/prisma'
import { requireClassAccess } from '~~/server/utils/require-session'
import {
  requireComponentInClass,
  requireFormGroupInClass,
  requireFormInClass,
} from '~~/server/utils/require-form-resource'
import { getQuery, setResponseStatus, type H3Event } from 'h3'

type ActionName =
  | 'listFormGroups'
  | 'getOnlyActiveFormsinGroup'
  | 'getFormGroup'
  | 'resolveFormGroupRangeByDate'
  | 'getFormGroupSubmissions'
  | 'listForms'
  | 'createFormGroup'
  | 'createForm'
  | 'createComponent'
  | 'updateFormGroup'
  | 'updateForm'
  | 'updateComponent'
  | 'deleteFormGroup'
  | 'deleteForm'
  | 'deleteComponent'

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const hasOwnField = (value: Record<string, unknown> | null, key: string) =>
  Object.prototype.hasOwnProperty.call(value ?? {}, key)

const normalizeScalar = (value: unknown) => (Array.isArray(value) ? value[0] : value)

const toInt = (value: unknown, fieldName: string, required = true): number | null => {
  const normalized = normalizeScalar(value)

  if (normalized === undefined || normalized === null || normalized === '') {
    if (required) {
      throw createError({ statusCode: 400, statusMessage: `${fieldName} is required` })
    }

    return null
  }

  const parsed = typeof normalized === 'number' ? normalized : Number(normalized)

  if (!Number.isInteger(parsed)) {
    throw createError({ statusCode: 400, statusMessage: `${fieldName} must be an integer` })
  }

  return parsed
}

const toDate = (value: unknown, fieldName: string, required = true): Date | null => {
  const normalized = normalizeScalar(value)

  if (normalized === undefined || normalized === null || normalized === '') {
    if (required) {
      throw createError({ statusCode: 400, statusMessage: `${fieldName} is required` })
    }

    return null
  }

  if (typeof normalized === 'string') {
    const dateOnlyMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/)

    if (dateOnlyMatch) {
      const [, year, month, day] = dateOnlyMatch
      const parsed = new Date(Number(year), Number(month) - 1, Number(day))

      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.getFullYear() !== Number(year) ||
        parsed.getMonth() !== Number(month) - 1 ||
        parsed.getDate() !== Number(day)
      ) {
        throw createError({ statusCode: 400, statusMessage: `${fieldName} must be a valid date` })
      }

      return parsed
    }
  }

  const parsed = new Date(String(normalized))

  if (Number.isNaN(parsed.getTime())) {
    throw createError({ statusCode: 400, statusMessage: `${fieldName} must be a valid date` })
  }

  return parsed
}

const toBoolean = (value: unknown) => {
  const normalized = normalizeScalar(value)

  return normalized === true || normalized === 'true' || normalized === 1 || normalized === '1'
}

const toOptionalJson = (value: unknown) => {
  if (value === undefined) {
    return undefined
  }

  const normalized = normalizeScalar(value)

  if (typeof normalized === 'string') {
    try {
      return JSON.parse(normalized)
    } catch {
      return normalized
    }
  }

  return normalized
}

const formatIsoDate = (value: Date | null | undefined) => (value ? value.toISOString() : null)

const formatLocalYmd = (value: Date) => {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const assertNotPast = (date: Date, fieldName: string) => {
  if (formatLocalYmd(date) < formatLocalYmd(new Date())) {
    throw createError({ statusCode: 400, statusMessage: `${fieldName} must be today or a future date` })
  }
}

const assertDateRange = (startDate: Date, endDate: Date | null, fieldName: string) => {
  if (endDate && formatLocalYmd(endDate) < formatLocalYmd(startDate)) {
    throw createError({ statusCode: 400, statusMessage: `${fieldName} must be on or after the start date` })
  }
}

const endOfLocalDay = (date: Date | null) => {
  if (!date) return null
  const end = new Date(date)
  end.setHours(23, 59, 59, 999)
  return end
}

const formatDayName = (value: Date | null | undefined) => {
  if (!value) {
    return ''
  }

  return WEEKDAY_NAMES[value.getUTCDay()]
}

const formatDisplayDate = (value: Date | null | undefined) => {
  if (!value) {
    return ''
  }

  return value.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const getWeekBoundsUtc = (date: Date) => {
  const normalizedDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const daysSinceMonday = (normalizedDate.getUTCDay() + 6) % 7

  const monday = new Date(normalizedDate)
  monday.setUTCDate(normalizedDate.getUTCDate() - daysSinceMonday)
  monday.setUTCHours(0, 0, 0, 0)

  const sunday = new Date(monday)
  sunday.setUTCDate(monday.getUTCDate() + 6)
  sunday.setUTCHours(23, 59, 59, 999)

  return { monday, sunday }
}

const findOrCreateWeeklyFormGroup = async (date: Date, classId: string) => {
  const { monday, sunday } = getWeekBoundsUtc(date)

  const existingGroup = await prisma.formGroup.findFirst({
    where: {
      class: classId,
      OR: [
        {
          startDate: monday,
        },
        {
          startDate: { lte: date },
          OR: [{ endDate: null }, { endDate: { gte: date } }],
        },
      ],
    },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: { id: true },
  })

  if (existingGroup) {
    return existingGroup.id
  }

  const createdGroup = await prisma.formGroup.create({
    data: {
      startDate: monday,
      endDate: sunday,
      class: classId,
    },
    select: { id: true },
  })

  return createdGroup.id
}

const findMatchingFormGroupByDate = async (date: Date, classId?: string) => {
  return await prisma.formGroup.findFirst({
    where: {
      ...(classId ? { class: classId } : {}),
      startDate: { lte: date },
      OR: [
        { endDate: null },
        { endDate: { gte: date } },
      ],
    },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    select: { id: true, startDate: true, endDate: true },
  })
}

const getAction = (event: H3Event, body: Record<string, unknown> | null) => {
  const query = getQuery(event)
  return (query.action ?? body?.action) as ActionName | undefined
}

const mapComponent = (component: {
  id: number
  form: number
  order: number
  questionType: string
  questionText: string
  questionOptions: unknown
}) => ({
  id: component.id,
  form: component.form,
  order: component.order,
  questionType: component.questionType,
  type: component.questionType,
  questionText: component.questionText,
  text: component.questionText,
  questionOptions: component.questionOptions ?? null,
  choices: component.questionOptions ?? null,
})

const mapForm = (
  form: {
    id: number
    order: number
    startDate: Date
    endDate: Date | null
    published: boolean
    formGroup: number
    title: string
    Components?: Array<{
      id: number
      form: number
      order: number
      questionType: string
      questionText: string
      questionOptions: unknown
    }>
  },
  groupStartDate?: Date,
  groupEndDate?: Date | null
) => {
  const startDate = form.startDate ? new Date(form.startDate) : null
  const weekStart = groupStartDate ? new Date(groupStartDate) : null

  return {
    id: form.id,
    order: form.order,
    startDate: formatIsoDate(startDate),
    endDate: formatIsoDate(form.endDate),
    published: form.published,
    formGroup: form.formGroup,
    formGroupStartDate: formatIsoDate(groupStartDate),
    formGroupEndDate: formatIsoDate(groupEndDate),
    status: form.published ? 'Active' : 'Unpublished',
    day: formatDayName(startDate),
    weekStart: weekStart ? weekStart.toISOString().slice(0, 10) : '',
    date: formatDisplayDate(startDate),
    title: form.title ?? `Form ${form.id}`,
    questions: (form.Components ?? [])
      .slice()
      .sort((left, right) => left.order - right.order)
      .map(mapComponent),
  }
}

const formGroupInclude = {
  Forms: {
    orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }],
    include: {
      Components: {
        orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }],
      },
    },
  },
}

const formInclude = {
  Components: {
    orderBy: [{ order: 'asc' as const }, { id: 'asc' as const }],
  },
  FormGroup: true,
}

export default defineEventHandler(async (event) => {
  const method = event.node.req.method ?? 'GET'
  const body = method === 'GET' ? null : ((await readBody(event).catch(() => null)) as Record<string, unknown> | null)
  const action = getAction(event, body)
  const query = getQuery(event)
  const rawClassToken = normalizeScalar(query.classId ?? body?.classId)
  const classToken = typeof rawClassToken === 'string' && rawClassToken.trim() ? rawClassToken.trim() : null
  const classId = classToken ? (await requireClassAccess(event, classToken)).classId : null

  if (method !== 'GET' && !action) { throw createError({ statusCode: 400, statusMessage: 'Missing action' }) }

  if (!classId && method !== 'GET') {
    throw createError({ statusCode: 400, statusMessage: 'classId is required' })
  }

  if (method === 'GET') {
    if (!classId) {
      throw createError({ statusCode: 403, statusMessage: 'Class access is required' })
    }

    const selectedAction = action ?? 'listFormGroups'

    if (selectedAction === 'listFormGroups') {
      const groups = await prisma.formGroup.findMany({
        where: classId ? { class: classId } : undefined,
        orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
        include: formGroupInclude,
      })

      return groups.map((group) => ({
        id: group.id,
        startDate: formatIsoDate(group.startDate),
        endDate: formatIsoDate(group.endDate),
        forms: group.Forms.map((form) => mapForm(form, group.startDate, group.endDate)),
      }))
    }

    if (selectedAction === 'getFormGroup') {
      const groupId = toInt(getQuery(event).id, 'id')

      const group = await prisma.formGroup.findFirst({
        where: {
          id: groupId as number,
          ...(classId ? { class: classId } : {}),
        },
        include: formGroupInclude,
      })

      if (!group) {
        throw createError({ statusCode: 404, statusMessage: 'Form group not found' })
      }

      return {
        id: group.id,
        startDate: formatIsoDate(group.startDate),
        endDate: formatIsoDate(group.endDate),
        forms: group.Forms.map((form) => mapForm(form, group.startDate, group.endDate)),
      }
    }

    if (selectedAction === 'listForms') {
      const formGroupId = query.formGroup !== undefined ? toInt(query.formGroup, 'formGroup', false) : null
      const weeklyDate =
        !!query.weeklyDate
          ? (toDate(query.weeklyDate, 'weeklyDate') as Date)
          : null

      const where: Prisma.FormWhereInput = classId
        ? { FormGroup: { class: classId } }
        : {}

      if (formGroupId !== null) { where.formGroup = formGroupId }

      if (weeklyDate) {
        const matchingGroup = await findMatchingFormGroupByDate(weeklyDate, classId ?? undefined)

        if (!matchingGroup) {
          return []
        }

        where.formGroup = matchingGroup.id
        where.startDate = matchingGroup.endDate
          ? { gte: matchingGroup.startDate, lte: matchingGroup.endDate }
          : { gte: matchingGroup.startDate }
      }

      if (query.published) { where.published = toBoolean(query.published) }

      const forms = await prisma.form.findMany({
        where,
        orderBy: [{ formGroup: 'asc' }, { order: 'asc' }, { id: 'asc' }],
        include: formInclude,
      })

      return forms.map((form) => mapForm(form, form.FormGroup.startDate, form.FormGroup.endDate))
    }

    if (selectedAction === 'resolveFormGroupRangeByDate') {
      const weeklyDate = toDate(getQuery(event).weeklyDate, 'weeklyDate') as Date
      const matchingGroup = await findMatchingFormGroupByDate(weeklyDate, classId ?? undefined)

      if (!matchingGroup) {
        return {
          found: false,
          formGroupId: null,
          startDate: null,
          endDate: null,
        }
      }

      return {
        found: true,
        formGroupId: matchingGroup.id,
        startDate: formatIsoDate(matchingGroup.startDate),
        endDate: formatIsoDate(matchingGroup.endDate),
      }
    }

    if (selectedAction === 'getFormGroupSubmissions') {
      const formGroupId = toInt(getQuery(event).formGroupId, 'formGroupId')

      const forms = await prisma.form.findMany({
        where: {
          formGroup: formGroupId as number,
          ...(classId ? { FormGroup: { class: classId } } : {}),
        },
        select: { id: true },
      })

      const formIds = forms.map((f) => f.id)

      if (formIds.length === 0) {
        return { submissions: [], totalEntries: 0 }
      }

      const submissions = await prisma.formSubmission.findMany({
        where: { form: { in: formIds } },
        include: {
          Student: true,
          Form: { select: { id: true, title: true, startDate: true } },
        },
      })

      return {
        submissions: submissions.map((sub) => ({
          id: sub.id,
          studentId: sub.student,
          studentName: sub.Student.name,
          formId: sub.form,
          formTitle: sub.Form.title ?? `Form ${sub.Form.id}`,
          submissionDate: sub.submissionDate.toISOString(),
        })),
        totalEntries: submissions.length,
      }
    }

    if (selectedAction === 'getOnlyActiveFormsinGroup') {
      const where: Prisma.FormWhereInput = classId
        ? { FormGroup: { class: classId } }
        : {}

      if (query.formGroup !== null) { where.formGroup = Number(query.formGroup) }
      where.published = true

      return await prisma.form.findMany({
        where,
        orderBy: [{ formGroup: 'asc' }, { order: 'asc' }, { id: 'asc' }],
      })
    }


    throw createError({ statusCode: 400, statusMessage: 'Unknown action' })
  }



  if (method === 'POST') {
    if (action === 'createFormGroup') {
      const startDate = toDate(body?.startDate, 'startDate')
      const endDate = endOfLocalDay(hasOwnField(body, 'endDate') ? toDate(body?.endDate, 'endDate', false) : null)
      assertNotPast(startDate as Date, 'Weekly start date')
      assertDateRange(startDate as Date, endDate, 'Weekly end date')
      if (endDate) assertNotPast(endDate, 'Weekly end date')
      const created = await prisma.formGroup.create({
        data: {
          startDate: startDate as Date,
          endDate,
          class: classId as string,
        },
        include: formGroupInclude,
      })

      setResponseStatus(event, 201)

      return {
        success: true,
        message: 'Form group created',
        data: {
          id: created.id,
          startDate: formatIsoDate(created.startDate),
          endDate: formatIsoDate(created.endDate),
          forms: created.Forms.map((form) => mapForm(form, created.startDate, created.endDate)),
        },
      }
    }

    if (action === 'createForm') {
      const startDate = toDate(body?.startDate, 'startDate') as Date
      const endDate = hasOwnField(body, 'endDate') ? toDate(body?.endDate, 'endDate', false) : null
      const published = hasOwnField(body, 'published') ? toBoolean(body?.published) : false
      assertNotPast(startDate, 'Form start date')
      assertDateRange(startDate, endDate, 'Form end date')
      if (endDate) assertNotPast(endDate, 'Form end date')
      const title = hasOwnField(body, 'title') ? String(body?.title ?? '').trim() || null : null
      const explicitOrder = hasOwnField(body, 'order') ? toInt(body?.order, 'order', false) : null
      const requestedGroupId = hasOwnField(body, 'formGroup')
        ? toInt(body?.formGroup, 'formGroup', false)
        : null

      let resolvedFormGroupId: number

      if (requestedGroupId !== null) {
        const requestedGroup = await prisma.formGroup.findFirst({
          where: { id: requestedGroupId, class: classId as string },
          select: { id: true },
        })

        resolvedFormGroupId = requestedGroup
          ? requestedGroup.id
          : await findOrCreateWeeklyFormGroup(startDate, classId as string)
      } else {
        resolvedFormGroupId = await findOrCreateWeeklyFormGroup(startDate, classId as string)
      }

      const existingMax = await prisma.form.aggregate({
        where: { formGroup: resolvedFormGroupId },
        _max: { order: true },
      })

      const createData: Record<string, unknown> = {
          formGroup: resolvedFormGroupId,
          startDate,
          endDate,
          published,
          order: explicitOrder ?? ((existingMax._max.order ?? -1) + 1),
      }

      if (title) {
        createData.title = title
      }

      const created = await prisma.form.create({
        data: createData as Prisma.FormUncheckedCreateInput,
        include: formInclude,
      })

      setResponseStatus(event, 201)

      return {
        success: true,
        message: 'Form created',
        data: mapForm(created, created.FormGroup.startDate, created.FormGroup.endDate),
      }
    }

    if (action === 'createComponent') {
      const form = toInt(body?.form, 'form')
      const questionType = String(body?.questionType ?? '').trim()
      const questionText = String(body?.questionText ?? '').trim()

      if (!questionType) {
        throw createError({ statusCode: 400, statusMessage: 'questionType is required' })
      }

      if (!questionText) {
        throw createError({ statusCode: 400, statusMessage: 'questionText is required' })
      }

      await requireFormInClass(form as number, classId as string)

      const explicitOrder = hasOwnField(body, 'order') ? toInt(body?.order, 'order', false) : null

      const existingMax = await prisma.formComponent.aggregate({
        where: { form: form as number },
        _max: { order: true },
      })

      const created = await prisma.formComponent.create({
        data: {
          form: form as number,
          order: explicitOrder ?? ((existingMax._max.order ?? -1) + 1),
          questionType,
          questionText,
          questionOptions: toOptionalJson(body?.questionOptions) ?? null,
        },
      })

      setResponseStatus(event, 201)

      return {
        success: true,
        message: 'Form component created',
        data: mapComponent(created),
      }
    }

    throw createError({ statusCode: 400, statusMessage: 'Unknown action' })
  }

  if (method === 'PUT') {
    if (action === 'updateFormGroup') {
      const id = toInt(body?.id, 'id')
      await requireFormGroupInClass(id as number, classId as string)
      const data: {
        startDate?: Date
        endDate?: Date | null
      } = {}

      if (hasOwnField(body, 'startDate')) {
        data.startDate = toDate(body?.startDate, 'startDate') as Date
      }

      if (hasOwnField(body, 'endDate')) {
        data.endDate = endOfLocalDay(toDate(body?.endDate, 'endDate', false))
      }

      const currentGroup = await prisma.formGroup.findUnique({
        where: { id: id as number },
        select: { startDate: true, endDate: true, Forms: { select: { startDate: true } } },
      })
      if (!currentGroup) throw createError({ statusCode: 404, statusMessage: 'Form group not found' })
      const nextStartDate = data.startDate ?? currentGroup.startDate
      const nextEndDate = data.endDate === undefined ? currentGroup.endDate : data.endDate
      assertDateRange(nextStartDate, nextEndDate, 'Weekly end date')
      if (formatLocalYmd(nextStartDate) !== formatLocalYmd(currentGroup.startDate)) {
        assertNotPast(nextStartDate, 'Weekly start date')
      }
      if (nextEndDate && (!currentGroup.endDate || formatLocalYmd(nextEndDate) !== formatLocalYmd(currentGroup.endDate))) {
        assertNotPast(nextEndDate, 'Weekly end date')
      }
      if (currentGroup.Forms.some((form) =>
        formatLocalYmd(form.startDate) < formatLocalYmd(nextStartDate) ||
        (nextEndDate && formatLocalYmd(form.startDate) > formatLocalYmd(nextEndDate))
      )) {
        throw createError({ statusCode: 400, statusMessage: 'The date range must include every form in this week' })
      }

      const updated = await prisma.formGroup.update({
        where: { id: id as number },
        data,
        include: formGroupInclude,
      })

      return {
        success: true,
        message: 'Form group updated',
        data: {
          id: updated.id,
          startDate: formatIsoDate(updated.startDate),
          endDate: formatIsoDate(updated.endDate),
          forms: updated.Forms.map((form) => mapForm(form, updated.startDate, updated.endDate)),
        },
      }
    }

    if (action === 'updateForm') {
      const id = toInt(body?.id, 'id')
      await requireFormInClass(id as number, classId as string)
      const data: {
        formGroup?: number
        startDate?: Date
        endDate?: Date | null
        published?: boolean
        order?: number
        title?: string | null
      } = {}

      if (hasOwnField(body, 'formGroup')) {
        const formGroup = toInt(body?.formGroup, 'formGroup')
        await requireFormGroupInClass(formGroup as number, classId as string)

        data.formGroup = formGroup as number
      }

      if (hasOwnField(body, 'startDate')) {
        data.startDate = toDate(body?.startDate, 'startDate') as Date
        const existing = await prisma.form.findFirst({
          where: { id: id as number },
          select: { startDate: true },
        })
        if (!existing || formatLocalYmd(data.startDate) !== formatLocalYmd(existing.startDate)) {
          assertNotPast(data.startDate, 'Form start date')
        }
        if (!hasOwnField(body, 'formGroup')) {
          data.formGroup = await findOrCreateWeeklyFormGroup(data.startDate, classId as string)
        }
      }

      if (hasOwnField(body, 'endDate')) {
        data.endDate = toDate(body?.endDate, 'endDate', false)
      }

      if (data.startDate || data.endDate) {
        const existing = await prisma.form.findFirst({
          where: { id: id as number },
          select: { startDate: true, endDate: true },
        })
        if (!existing) throw createError({ statusCode: 404, statusMessage: 'Form not found' })
        const nextStartDate = data.startDate ?? existing.startDate
        const nextEndDate = data.endDate === undefined ? existing.endDate : data.endDate
        assertDateRange(nextStartDate, nextEndDate, 'Form end date')
        if (nextEndDate && (!existing.endDate || formatLocalYmd(nextEndDate) !== formatLocalYmd(existing.endDate))) {
          assertNotPast(nextEndDate, 'Form end date')
        }
      }

      if (hasOwnField(body, 'published')) {
        data.published = toBoolean(body?.published)
      }

      if (hasOwnField(body, 'order')) {
        data.order = toInt(body?.order, 'order') as number
      }

      if (hasOwnField(body, 'title')) {
        const title = String(body?.title ?? '').trim()
        data.title = title || null
      }

      const updated = await prisma.form.update({
        where: { id: id as number },
        data: data as Prisma.FormUncheckedUpdateInput,
        include: formInclude,
      })

      return {
        success: true,
        message: 'Form updated',
        data: mapForm(updated, updated.FormGroup.startDate, updated.FormGroup.endDate),
      }
    }

    if (action === 'updateComponent') {
      const id = toInt(body?.id, 'id')
      await requireComponentInClass(id as number, classId as string)
      const data: Prisma.FormComponentUpdateInput = {}

      if (hasOwnField(body, 'form')) {
        const form = toInt(body?.form, 'form')
        await requireFormInClass(form as number, classId as string)

        data.Form = {
          connect: { id: form as number },
}
      }

      if (hasOwnField(body, 'order')) {
        data.order = toInt(body?.order, 'order') as number
      }

      if (hasOwnField(body, 'questionType')) {
        const questionType = String(body?.questionType ?? '').trim()

        if (!questionType) {
          throw createError({ statusCode: 400, statusMessage: 'questionType is required' })
        }

        data.questionType = questionType
      }

      if (hasOwnField(body, 'questionText')) {
        const questionText = String(body?.questionText ?? '').trim()

        if (!questionText) {
          throw createError({ statusCode: 400, statusMessage: 'questionText is required' })
        }

        data.questionText = questionText
      }

      if (hasOwnField(body, 'questionOptions')) {
        data.questionOptions = toOptionalJson(body?.questionOptions)
      }

      const updated = await prisma.formComponent.update({
        where: { id: id as number },
        data,
      })

      return {
        success: true,
        message: 'Form component updated',
        data: mapComponent(updated),
      }
    }

    throw createError({ statusCode: 400, statusMessage: 'Unknown action' })
  }

  if (method === 'DELETE') {
    if (action === 'deleteFormGroup') {
      const id = toInt(body?.id ?? getQuery(event).id, 'id')
      await requireFormGroupInClass(id as number, classId as string)

      await prisma.formGroup.delete({
        where: { id: id as number },
      })

      return {
        success: true,
        message: 'Form group deleted',
      }
    }

    if (action === 'deleteForm') {
      const id = toInt(body?.id ?? getQuery(event).id, 'id')
      await requireFormInClass(id as number, classId as string)

      await prisma.form.delete({
        where: { id: id as number },
      })

      return {
        success: true,
        message: 'Form deleted',
      }
    }

    if (action === 'deleteComponent') {
      const id = toInt(body?.id ?? getQuery(event).id, 'id')
      await requireComponentInClass(id as number, classId as string)

      await prisma.formComponent.delete({
        where: { id: id as number },
      })

      return {
        success: true,
        message: 'Form component deleted',
      }
    }

    throw createError({ statusCode: 400, statusMessage: 'Unknown action' })
  }

  throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })
})
