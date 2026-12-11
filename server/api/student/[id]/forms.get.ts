import { availableOn } from '../../../utils/form-availability'
import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/require-session'
import { ensureMlkClassMembership } from '../../../utils/ensure-mlk-class-membership'

export default defineEventHandler(async (event) => {
  const session = await requireSession(event)
  const studentId = Number(event.context.params?.id)

  if (!Number.isInteger(studentId) || studentId < 1) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid student ID' })
  }

  await ensureMlkClassMembership(session.user.id)
  const student = await prisma.student.findFirst({
    where: { id: studentId, parentUserId: session.user.id },
    select: { Classes: { select: { id: true, name: true } } },
  })

  if (!student) {
    throw createError({ statusCode: 404, statusMessage: 'Student not found' })
  }

  const classes = student.Classes.map((classroom) => ({
    ...classroom,
    isEnrolled: true,
  }))

  const now = new Date()
  const classId = typeof getQuery(event).classId === 'string' ? String(getQuery(event).classId) : null

  if (classId && classId !== 'all' && !student.Classes.some((classroom) => classroom.id === classId)) {
    throw createError({ statusCode: 403, statusMessage: 'Student is not in this class' })
  }

  const forms = await prisma.form.findMany({
    where: {
      FormGroup: { class: classId && classId !== 'all' ? classId : { in: classes.map(c => c.id) } },
      published: true,
      ...availableOn(now),
    },
    orderBy: [{ startDate: 'desc' }, { order: 'asc' }, { id: 'asc' }],
    include: { FormGroup: { select: { class: true } }, Components: { orderBy: [{ order: 'asc' }, { id: 'asc' }] } },
  })

  return {
    classes,
    selectedClassId: classId,
    forms,
    formComponents: Object.fromEntries(forms.map((form) => [form.id, form.Components])),
  }
})
