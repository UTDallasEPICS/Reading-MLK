import { prisma } from '../../utils/prisma'
import { auth } from '../../utils/auth'
import { emailSchema } from '~~/server/utils/schemas'
import { mailer, fromAddress, appBaseUrl, renderReadingHuddleEmail } from '../../utils/email'
import crypto from 'node:crypto'

export default defineEventHandler(async (event) => {
  const session = await auth.api.getSession({
    headers: event.headers,
  })

  if (!session?.user) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    })
  }

  const body = await readBody(event)

  const newEmail = emailSchema.safeParse(body.email)

  if (!newEmail.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid email',
    })
  }
  if (newEmail.data === session.user.email?.trim().toLowerCase()) {
    throw createError({
      statusCode: 400,
      statusMessage: 'That is already your current email',
    })
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: newEmail.data },
    select: { id: true },
  })

  if (existingUser) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Email already in use',
    })
  }

  const expiresAt = new Date(Date.now() + 1000 * 60 * 60) // 1 hour

  const tokenPlain = crypto.randomBytes(32).toString('hex')
  const tokenHash = crypto.createHash('sha256').update(tokenPlain).digest('hex')

  await prisma.pendingEmailChange.upsert({
    where: { userId: session.user.id },
    update: { newEmail: newEmail.data, token: tokenHash, expiresAt },
    create: { userId: session.user.id, newEmail: newEmail.data, token: tokenHash, expiresAt },
  })

  const confirmUrl = `${appBaseUrl()}/api/users/confirm-email-change?token=${tokenPlain}`

  try {
    await mailer.sendMail({
      from: fromAddress(),
      to: newEmail.data,
      subject: 'Confirm your new Reading Huddle email',
      text: `Confirm your new Reading Huddle email address:\n\n${confirmUrl}\n\nThis link expires in 1 hour. If you did not request this change, ignore this email.`,
      attachments: [
        {
          filename: 'reading-huddle-logo.png',
          path: `${process.cwd()}/public/logo.png`,
          cid: 'reading-huddle-logo',
          contentDisposition: 'inline',
        },
      ],
      html: renderReadingHuddleEmail({
        title: 'Confirm your email change',
        preheader: 'Confirm the new email address for your Reading Huddle account.',
        body: [
          'You requested to change the email address on your Reading Huddle account.',
          'Use the button below to confirm your new address. This link expires in 1 hour.',
          'If you did not request this change, you can safely ignore this email.',
        ],
        actionText: 'Confirm Email Change',
        actionUrl: confirmUrl,
        footerText: 'Your email address will not change until you confirm this request.',
      }),
    })
  } catch (e) {
    console.error('SMTP send failed', e)
    throw createError({ statusCode: 500, statusMessage: 'Email delivery failed. Please try again later.' })
  }

  return {
    success: true,
    message: 'Confirmation email sent to your new address',
  }
})