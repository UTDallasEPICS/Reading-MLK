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
  body: string
  actionText: string
  actionUrl: string
  footerText: string
}) {
  const safeBody = escapeHtml(body)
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
    <meta name="color-scheme" content="light dark">
    <style>
      @media (prefers-color-scheme: dark) {
        .canvas { background:#141a2a !important; }
        .card { background:#20283b !important; }
        .heading { color:#fff4df !important; }
        .copy, .footnote { color:#d3d6df !important; }
        .action { background:#f2bf64 !important; color:#182139 !important; }
      }
      [data-ogsc] .action, [data-ogsb] .action { background:#f2bf64 !important; color:#182139 !important; }
    </style>
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background:#f8efe5;font-family:Arial,Helvetica,sans-serif;color:#111a3b;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="canvas" style="background:#f8efe5;">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="card" style="max-width:520px;background:#fffdf8;border-top:4px solid #b97d30;border-radius:12px;">
            <tr>
              <td style="padding:24px;">
                <a href="${escapeHtml(readingHuddleUrl('/'))}" style="display:inline-block;">
                  <img src="cid:reading-huddle-logo" width="84" height="84" alt="Reading Huddle home" style="display:block;border:0;border-radius:8px;">
                </a>
                <h1 class="heading" style="margin:16px 0 10px;font-family:Georgia,serif;font-size:30px;line-height:1.18;color:#182139;">${safeTitle}</h1>
                <p class="copy" style="margin:0;font-size:16px;line-height:1.55;color:#465065;">${safeBody}</p>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
                  <tr>
                    <td align="center" bgcolor="#182139" class="action" style="background:#182139;border-radius:8px;">
                      <a href="${safeActionUrl}" class="action" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:bold;line-height:20px;text-decoration:none;color:#ffffff;border-radius:8px;">${safeActionText}</a>
                    </td>
                  </tr>
                </table>
                <p class="footnote" style="border-top:1px solid #c9bba7;padding-top:14px;margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b7280;">${safeFooter}</p>
              </td>
            </tr>
          </table>

        </td>
      </tr>
    </table>
  </body>
</html>
`.trim()
}
