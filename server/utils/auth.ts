import { betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { prisma } from './prisma'
import { magicLink } from 'better-auth/plugins'
import { mailer, fromAddress, renderReadingHuddleEmail } from './email'

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: 'sqlite',
  }),

  baseURL: process.env.BETTER_AUTH_URL,

  user: {
    additionalFields: {
      role: {
        type: 'string',
        input: false,
        defaultValue: 'reader',
      },
    },
  },

  plugins: [
    magicLink({
      disableSignUp: true,
      async sendMagicLink({ email, url }) {
        try {
          const text = 'Sign in to Reading Huddle:\n\n' + url
          await mailer.sendMail({
            from: fromAddress(),
            to: email,
            subject: 'Sign in to Reading Huddle',
            text,
            attachments: [
              {
                filename: 'reading-huddle-logo.jpg',
                path: `${process.cwd()}/public/logo.jpg`,
                cid: 'reading-huddle-logo',
                contentDisposition: 'inline',
              },
            ],
            html: renderReadingHuddleEmail({
              title: 'Sign in to Reading Huddle',
              preheader: 'Use this secure link to sign in to your Reading Huddle account.',
              body: 'Use this one-time link to sign in. It expires shortly.',
              actionText: 'Sign in',
              actionUrl: url,
              footerText: 'Keep this link private. If you didn’t request it, you can ignore this email.',
            }),
          })
        } catch (e) {
          console.error('SMTP send failed', e)
          throw createError({ statusCode: 500, statusMessage: 'Email delivery failed. Please try again later.' })
        }
      },
    }),
  ],
})