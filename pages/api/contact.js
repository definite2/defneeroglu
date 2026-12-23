const MAX_LENGTH = { name: 100, email: 254, message: 1001 }
const EMAIL_PATTERN = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char])

// Returns the trimmed fields, or null if any of them is missing, too long or malformed
const parseBody = (body) => {
  const fields = {}
  for (const [key, maxLength] of Object.entries(MAX_LENGTH)) {
    const value = body?.[key]
    if (typeof value !== 'string') return null
    fields[key] = value.trim()
    if (!fields[key] || fields[key].length > maxLength) return null
  }
  if (!EMAIL_PATTERN.test(fields.email)) return null
  // The name ends up in the subject header, so keep it on a single line
  fields.name = fields.name.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
  return fields
}

export default async function sendEmail(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const fields = parseBody(req.body)
  if (!fields) {
    return res.status(400).json({ error: 'Invalid name, email or message' })
  }

  const { name, email, message } = fields
  const domain = process.env.MAILGUN_DOMAIN
  const auth = Buffer.from(`api:${process.env.MAILGUN_API_KEY}`).toString('base64')

  const form = new URLSearchParams()
  form.append('from', `Contact form <mailgun@${domain}>`)
  form.append('to', process.env.CONTACT_EMAIL)
  form.append('subject', `Message from ${name}`)
  form.append('html', `<div>${escapeHtml(message)}</div><p>Sent from: ${escapeHtml(email)}</p>`)

  try {
    const response = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    })

    if (!response.ok) {
      // Log the details, but don't expose Mailgun's response to the visitor
      console.error('Mailgun error', response.status, await response.text())
      return res.status(502).json({ error: 'Message could not be sent' })
    }
  } catch (error) {
    console.error('Contact form error', error)
    return res.status(500).json({ error: 'Message could not be sent' })
  }

  return res.status(200).json({ error: '' })
}
