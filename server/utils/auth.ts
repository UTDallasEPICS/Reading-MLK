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
                filename: 'reading-huddle-logo.png',
                path: `${process.cwd()}/public/logo.png`,
                cid: 'reading-huddle-logo',
                contentDisposition: 'inline',
              },
            ],
            html: renderReadingHuddleEmail({
              title: 'Sign in to Reading Huddle',
              preheader: 'Use this secure link to sign in to your Reading Huddle account.',
              body: [
                'Click the button below to securely sign in. This link will work for a short time and can only be used once.',
                'If you did not request this sign-in link, you can safely ignore this email.',
              ],
              actionText: 'Sign in',
              actionUrl: url,
              footerText: 'For your security, do not share this link with anyone.',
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