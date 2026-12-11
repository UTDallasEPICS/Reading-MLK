import { announcementCreateSchema } from '../../utils/schemas'
import { prisma } from '../../utils/prisma'
import { requireClassAccess } from '../../utils/require-session'
import { createError } from 'h3'

export default defineEventHandler(async (event) => {
  const method = event.node.req.method

  if (method === 'DELETE' || method === 'PATCH') {
    const query = getQuery(event)
    const classToken = typeof query.classId === 'string' ? query.classId : ''

    if (!classToken) {
      throw createError({ statusCode: 400, statusMessage: 'classId is required' })
    }

    const { classId } = await requireClassAccess(event, classToken)

    const id = event.context.params?.id

    if (!id) {
      throw createError({ statusCode: 400, statusMessage: 'Missing announcement ID' })
    }

    const numericId = Number(id)

    if (!Number.isSafeInteger(numericId) || numericId < 1) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid announcement ID — must be a whole number' })
    }

    try {
      const announcement = await prisma.announcement.findFirst({
        where: { id: numericId, class: classId },
        select: { id: true },
      })

      if (!announcement) {
        throw createError({ statusCode: 404, statusMessage: 'Announcement not found in this class' })
      }

      if (method === 'PATCH') {
        const parsed = announcementCreateSchema.safeParse(await readBody(event))
        if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid announcement details' })
        const { content, postDate, expiryDate } = parsed.data
        return prisma.announcement.update({ where: { id: numericId, class: classId }, data: { content, postDate, expiryDate: expiryDate ?? null } })
      }
      await prisma.announcement.delete({ where: { id: announcement.id } })
      return { success: true }
    } catch (e: any) {
      if (e?.statusCode) {
        throw e
      }

      if (e?.code === 'P2025') {
        throw createError({
          statusCode: 404,
          statusMessage: 'Announcement not found',
        })
      }

      throw createError({
        statusCode: 500,
        statusMessage: 'Could not save announcement changes',
      })
    }
  }

  throw createError({
    statusCode: 405,
    statusMessage: 'Method Not Allowed',
  })
})
