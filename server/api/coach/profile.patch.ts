import { z } from 'zod'
import { prisma } from '../../utils/prisma'
import { requireCoach } from '../../utils/require-session'
import { zipSchema } from '../../utils/schemas'

const schoolSchema = z.object({
  school: z.string().trim().min(1).max(160),
  district: z.string().trim().min(1).max(160),
  zipcode: zipSchema,
})

export default defineEventHandler(async event => {
  const session = await requireCoach(event)
  const input = schoolSchema.safeParse(await readBody(event))
  if (!input.success) throw createError({ statusCode: 400, statusMessage: 'Enter your school, district, and five-digit ZIP code.' })
  const coach = await prisma.coach.findUniqueOrThrow({ where: { userId: session.user.id } })
  if (coach.school === input.data.school && coach.district === input.data.district && coach.zipcode === input.data.zipcode) return { success: true }
  await prisma.coach.update({
    where: { id: coach.id },
    data: { ...input.data, ...(['teacher', 'teacher_denied'].includes(coach.tag) ? { verified: false, tag: 'teacher' } : {}) },
  })
  return { success: true }
})
