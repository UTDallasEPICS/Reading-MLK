import { prisma } from '../../utils/prisma'
import { getQuery, createError } from 'h3'
import { requireClassAccess, requireSession } from '../../utils/require-session'
import { announcementCreateSchema } from '../../utils/schemas'

// GET /api/announcement?active=true to get only active announcements
export default defineEventHandler(async (event) => {
  const method = event.node.req.method
  const query = getQuery(event)
  const now = new Date()
  const classToken = typeof query.classId === 'string' ? query.classId : null

  if (method === 'GET') {
    let scope: { class: string } | { Class: { Students: { some: { id: number; parentUserId: string } } } }

    if (classToken) {
      scope = { class: (await requireClassAccess(event, classToken)).classId }
    } else {
      const session = await requireSession(event)
      const studentId = Number(query.studentId)
      if (!Number.isSafeInteger(studentId) || studentId <= 0) {
        throw createError({ statusCode: 400, statusMessage: 'Select a reader profile' })
      }
      scope = { Class: { Students: { some: { id: studentId, parentUserId: session.user.id } } } }
    }

    const activeWhere = !classToken || query.active === 'true'
      ? {
          postDate: { lte: now },
          OR: [{ expiryDate: null }, { expiryDate: { gte: now } }],
        }
      : {}
    
    return await prisma.announcement.findMany({
      where: {
        ...activeWhere,
        ...scope,
      },
      orderBy: { postDate: 'desc' },
    })
  }

  if (method === 'POST') {
    const rawBody = await readBody(event)
    const requestedClassId = typeof rawBody?.classId === 'string' ? rawBody.classId : ''

    if (!requestedClassId) {
      throw createError({ statusCode: 400, statusMessage: 'classId is required' })
    }

    const { classId, coachId } = await requireClassAccess(event, requestedClassId)
    const body = announcementCreateSchema.safeParse(rawBody)
    
    if (!body.success) {
      throw createError({
        statusCode: 400,
        statusMessage: body.error.issues[0]?.message ?? 'Invalid announcement information',
      })
    }

    return await prisma.announcement.create({
      data: {
        content: body.data.content,
        postDate: body.data.postDate,
        expiryDate: body.data.expiryDate ?? null,
        author: coachId,
        class: classId,
      },
    })
  }
})
