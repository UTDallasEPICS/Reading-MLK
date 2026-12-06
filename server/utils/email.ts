import nodemailer from 'nodemailer'

export const mailer = nodemailer.createTransport({
  host: process.env.EMAIL_SERVER_HOST,
  port: Number(process.env.EMAIL_SERVER_PORT),
  secure: process.env.EMAIL_SERVER_SECURE === 'true',
  auth: {
    user: process.env.EMAIL_SERVER_USER,
    pass: process.env.EMAIL_SERVER_PASSWORD,
  },
})

export const fromAddress = () =>
  process.env.EMAIL_FROM || process.env.EMAIL_SERVER_USER

export const appBaseUrl = () =>
  (process.env.BETTER_AUTH_URL || 'http://localhost:3000').replace(/\/+$/, '')

export const readingHuddleUrl = (path = '') =>
  `${appBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

export function renderReadingHuddleEmail({
  title,
  preheader,
  body,
  actionText,
  actionUrl,
  footerText,
}: {
  title: string
  preheader: string
  body: string[]
  actionText: string
  actionUrl: string
  footerText: string
}) {
  const safeBody = body.map((paragraph) => escapeHtml(paragraph))
  const safeTitle = escapeHtml(title)
  const safeActionText = escapeHtml(actionText)
  const safeActionUrl = escapeHtml(actionUrl)
  const safeFooter = escapeHtml(footerText)
  return `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background:#f8efe5;font-family:Arial,Helvetica,sans-serif;color:#111a3b;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8efe5;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 12px 32px rgba(17,26,59,0.12);">
            <tr>
              <td align="center" style="padding:28px 32px 20px;border-bottom:1px solid #f1e7dc;">
                <img src="cid:reading-huddle-logo" width="96" height="96" alt="Reading Huddle" style="display:block;width:96px;height:96px;object-fit:contain;">
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 32px;">
                <h1 style="margin:0 0 20px;font-size:28px;line-height:1.2;color:#111a3b;">${safeTitle}</h1>
                ${safeBody.map((paragraph) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#4b5563;">${paragraph}</p>`).join('\n')}
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
                  <tr>
                    <td align="center" bgcolor="#eba92f" style="border-radius:999px;">
                      <a href="${safeActionUrl}" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:bold;line-height:20px;text-decoration:none;color:#111a3b;border-radius:999px;">${safeActionText}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b7280;">${safeFooter}</p>
              </td>
            </tr>
          </table>
          <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#7c6f62;">
            <a href="${escapeHtml(readingHuddleUrl('/'))}" style="color:#7c6f62;text-decoration:underline;">Reading Huddle</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>
`.trim()
}
