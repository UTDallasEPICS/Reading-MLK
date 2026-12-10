import { prisma } from './prisma'

type ScheduleUpdate = { startDate?: Date; endDate?: Date | null; published?: boolean }

function day(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export async function validateFormScheduleUpdate(id: number, update: ScheduleUpdate) {
  if (!update.startDate && update.endDate === undefined && !update.published) return
  const form = await prisma.form.findUniqueOrThrow({
    where: { id },
    select: { startDate: true, endDate: true, published: true },
  })
  const start = day(update.startDate ?? form.startDate)
  const endDate = update.endDate === undefined ? form.endDate : update.endDate
  const today = day(new Date())
  const publishing = update.published && !form.published
  if (start < today && (publishing || start !== day(form.startDate))) {
    throw createError({ statusCode: 400, statusMessage: 'Form start date must be today or a future date' })
  }
  if (endDate && day(endDate) < start) {
    throw createError({ statusCode: 400, statusMessage: 'Form end date must be on or after the start date' })
  }
  if (endDate && day(endDate) < today && (!form.endDate || day(endDate) !== day(form.endDate))) {
    throw createError({ statusCode: 400, statusMessage: 'Form end date must be today or a future date' })
  }
}
