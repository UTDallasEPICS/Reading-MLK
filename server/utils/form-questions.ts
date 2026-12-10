import { z } from 'zod'
import type { Prisma } from '~~/prisma/generated/client'

const questionSchema = z.object({
  id: z.number().int().positive().optional(),
  questionType: z.string().min(1),
  questionText: z.string(),
  questionOptions: z.record(z.string(), z.json()),
})

export function parseFormQuestions(input: unknown) {
  const parsed = z.array(questionSchema).safeParse(input)
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid form questions' })
  return parsed.data
}

export function validatePublishedQuestions(questions: { questionType: string; questionText: string; questionOptions: unknown }[]) {
  for (const [index, question] of questions.entries()) {
    const prompt = question.questionText.replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim()
    if (question.questionType !== 'video' && !prompt) {
      throw createError({ statusCode: 400, statusMessage: `Enter the text for question ${index + 1} before publishing.` })
    }
    if (question.questionType === 'mcq') {
      const choices = (question.questionOptions as { choices?: unknown } | null)?.choices
      if (!Array.isArray(choices) || !choices.some(choice => choice?.correct === true && typeof choice.text === 'string' && choice.text.trim())) {
        throw createError({ statusCode: 400, statusMessage: `Mark a nonblank answer as correct for question ${index + 1}.` })
      }
    }
  }
}

export function questionWrites(questions: ReturnType<typeof parseFormQuestions>) {
  const update = []
  const create = []
  const ids: number[] = []
  for (const [order, { id, ...question }] of questions.entries()) {
    const data = { ...question, order, questionOptions: question.questionOptions as Prisma.InputJsonObject }
    if (id === undefined) create.push(data)
    else {
      ids.push(id)
      update.push({ where: { id }, data })
    }
  }
  return { deleteMany: { id: { notIn: ids } }, update, create }
}
