import { prisma } from '../../utils/prisma'
import { requireClassAccess } from '../../utils/require-session'
import { z } from 'zod'

const renameSchema = z.object({
  joinToken: z.string().min(1),
  name: z.string().trim().min(1).max(120),
})

export default defineEventHandler(async event => {
  const input = renameSchema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Enter a class name up to 120 characters.' })
  const { classId } = await requireClassAccess(event, input.data.joinToken)
  return prisma.class.update({ where: { id: classId }, data: { name: input.data.name }, select: { name: true } })
})
