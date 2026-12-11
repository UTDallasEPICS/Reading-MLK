import { z } from 'zod'

export const emailSchema = z.email({ pattern: z.regexes.html5Email }).trim().toLowerCase()

export const userCreateSchema = z.object({
  name: z.string().min(1).max(100),
  email: emailSchema,
  role: z.enum(['coach', 'reader']).default('reader'),
  tosCheck: z.literal(true, {
    message: 'You must accept the Terms of Service to create an account.',
  }),
})

export const zipSchema = z.string().regex(/^[0-9]{5}$/, 'Enter a five-digit ZIP code')

export const classCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(['Teacher', 'Study Group', 'Other']),
  school: z.string().trim().max(160).optional(),
  district: z.string().trim().max(160).optional(),
  zipcode: z.union([z.literal(''), zipSchema]).optional(),
}).refine(data => data.type !== 'Teacher' || (data.school && data.district && data.zipcode), {
  message: 'Teacher classrooms require a school, district, and five-digit ZIP code',
})

export const coachCreateSchema = z.object({
  settings: z.object({}).optional(),
})

export const studentCreateSchema = z.object({
  name: z.string('Invalid Name').min(1).max(35),
  petType: z.enum(['kangaroo', 'dragon', 'cat', 'panda', 'horse']),
})

export const studentUpdateSchema = z.object({
  name: z.string('Invalid Name').trim().min(1).max(35).optional(),
  settings: z
    .object(
      {
        dyslexiaFont: z.boolean().optional(),
        language: z.enum(['en', 'es']).optional(),
        pet: z
          .object({
            type: z.enum(['kangaroo', 'dragon', 'cat', 'panda', 'horse']),
            fedAt: z.string().optional(),
            wateredAt: z.string().optional(),
          })
          .optional(),
      },
      'Invalid Settings'
    )
    .optional(),
})

export const announcementCreateSchema = z.object({
  postDate: z.coerce.date(),
  expiryDate: z.coerce.date().nullish(),
  author: z.cuid2().nullish(),
  content: z.object({
    icon: z.string().max(8),
    title: z.string().min(1).max(250),
    body: z.string().max(5000).default(''),
  }),
})

export const formGroupCreateSchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
})

export const formCreateSchema = z.object({
  order: z.int(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  published: z.boolean(),
  author: z.cuid2(),
  formGroup: z.int(),
  title: z.string().min(1).max(250),
})

export const formUpdateSchema = z.object({
  order: z.int().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().nullish(),
  published: z.boolean().optional(),
  author: z.cuid2().nullish(),
  formGroup: z.int().optional(),
  title: z.string().min(1).max(250).optional(),
})

export const formComponentCreateSchema = z.object({
  form: z.int(),
  order: z.int().min(0),
  questionType: z.enum(['mcq', 'text', 'context', 'video']),
  questionText: z.string().min(1).max(2500),
  questionOptions: z.object({
    choices: z.array(z.object({ text: z.string().min(1), correct: z.boolean() })).optional(),
    video: z.string().optional(),
  }),
})

export const formSubmissionCreateSchema = z.object({
  student: z.int(),
  form: z.int(),
  classId: z.string().min(1).optional(),
  submissionDate: z.coerce.date().optional(),
})

export const submissionResponseCreateSchema = z.object({
  submission: z.int(),
  formComponent: z.int(),
  response: z.string().min(1).max(5000),
})

export type Email = z.infer<typeof emailSchema>
export type UserCreate = z.infer<typeof userCreateSchema>
export type CoachCreate = z.infer<typeof coachCreateSchema>
export type StudentCreate = z.infer<typeof studentCreateSchema>
export type StudentUpdate = z.infer<typeof studentUpdateSchema>
export type AnnouncementCreate = z.infer<typeof announcementCreateSchema>
export type FormCreate = z.infer<typeof formCreateSchema>
export type FormUpdate = z.infer<typeof formUpdateSchema>
export type FormGroupCreate = z.infer<typeof formGroupCreateSchema>
export type FormComponentCreate = z.infer<typeof formComponentCreateSchema>
export type FormSubmissionCreate = z.infer<typeof formSubmissionCreateSchema>
export type SubmissionResponseCreate = z.infer<typeof submissionResponseCreateSchema>
