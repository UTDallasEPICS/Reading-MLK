import { z } from 'zod'
import { prisma } from '../../../utils/prisma'
import { requireSession } from '../../../utils/require-session'
import {
  isPetType,
  nextPetStageAt,
  petCareCosts,
  petStageForForms,
  petStageNames,
  type PetAction,
} from '~~/shared/pet'
import type { Prisma } from '~~/prisma/generated/client'

const careSchema = z.object({ action: z.enum(['feed', 'water']) })

function careLevel(value: unknown, levelAfterCare: unknown, now = Date.now()) {
  const timestamp = typeof value === 'string' ? Date.parse(value) : NaN
  if (!Number.isFinite(timestamp)) return 100
  const elapsedTenMinuteIntervals = Math.floor(Math.max(0, now - timestamp) / 600_000)
  const startingLevel = typeof levelAfterCare === 'number' ? levelAfterCare : 100
  return Math.max(15, startingLevel - elapsedTenMinuteIntervals * 5)
}

function responseFor(student: { exp: number; settings: unknown; _count: { Submissions: number } }) {
  const settings = (
    student.settings && typeof student.settings === 'object' ? student.settings : {}
  ) as Record<string, unknown>
  const rawPet =
    settings.pet && typeof settings.pet === 'object'
      ? (settings.pet as Record<string, unknown>)
      : {}
  const type = isPetType(rawPet.type) ? rawPet.type : 'cat'
  const stage = petStageForForms(student._count.Submissions)
  return {
    type,
    completedForms: student._count.Submissions,
    stage,
    stageName: petStageNames[stage],
    nextStageAt: nextPetStageAt(stage),
    hunger: careLevel(rawPet.fedAt, rawPet.foodAfterCare),
    thirst: careLevel(rawPet.wateredAt, rawPet.waterAfterCare),
    xp: student.exp,
  }
}

export default defineEventHandler(async (event) => {
  const session = await requireSession(event)
  const id = Number(event.context.params?.id)
  if (!Number.isSafeInteger(id) || id <= 0)
    throw createError({ statusCode: 400, statusMessage: 'Invalid student' })

  const query = {
    where: { id, parentUserId: session.user.id },
    select: { exp: true, settings: true, _count: { select: { Submissions: true } } },
  } as const
  const missingStudent = () => createError({ statusCode: 404, statusMessage: 'Student not found' })
  if (event.method === 'GET') {
    const student = await prisma.student.findFirst(query)
    if (!student) throw missingStudent()
    return responseFor(student)
  }
  if (event.method !== 'POST')
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed' })

  const body = careSchema.safeParse(await readBody(event))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Invalid pet action' })
  const action = body.data.action as PetAction
  const cost = petCareCosts[action]
  return prisma.$transaction(async tx => {
    const student = await tx.student.findFirst(query)
    if (!student) throw missingStudent()
    if (student.exp < cost)
      throw createError({ statusCode: 400, statusMessage: `You need ${cost} XP` })

    const settings = (
      student.settings && typeof student.settings === 'object' ? student.settings : {}
    ) as Prisma.JsonObject
    const currentPet = (
      settings.pet && typeof settings.pet === 'object' ? settings.pet : {}
    ) as Prisma.JsonObject
    const feeding = action === 'feed'
    const now = Date.now()
    const level = feeding
      ? careLevel(currentPet.fedAt, currentPet.foodAfterCare, now)
      : careLevel(currentPet.wateredAt, currentPet.waterAfterCare, now)
    if (level >= 100) throw createError({ statusCode: 400, statusMessage: 'This bar is already full' })
    const nextLevel = Math.min(100, level + 10)
    const timestamp = new Date(now).toISOString()
    const pet = {
      ...currentPet,
      type: isPetType(currentPet.type) ? currentPet.type : 'cat',
      ...(feeding
        ? { fedAt: timestamp, foodAfterCare: nextLevel }
        : { wateredAt: timestamp, waterAfterCare: nextLevel }),
    }
    const updated = await tx.student.update({
      where: { id },
      data: { exp: { decrement: cost }, settings: { ...settings, pet } },
      select: { exp: true, settings: true, _count: { select: { Submissions: true } } },
    })
    return responseFor(updated)
  })
})
