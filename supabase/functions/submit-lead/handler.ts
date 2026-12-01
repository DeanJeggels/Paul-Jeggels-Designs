// The lead endpoint behind every form on pauljeggelsdesigns.co.za: checks and tidies what was sent, saves it to
// pjd_leads, makes a spec sheet PDF for a board from the 3D builder, and tells the n8n workflow that emails Paul.
//
// Everything it needs from outside comes in through createHandler, so tests can run the whole request against
// stand-ins (handler_test.ts). index.ts hands it the real things.
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'
import { adKeyword } from './adKeyword.ts'
import { notifyWorkflow } from './notify.ts'

export type Deps = {
  /** The Supabase client, with the service role. */
  // deno-lint-ignore no-explicit-any
  db: { from: (table: string) => any }
  /** Where the n8n workflow "PJD New Lead Notification" listens. */
  webhookUrl: string
  /** The logo for the top of the spec sheet: a JPEG on the site. */
  logoUrl?: string
  http?: typeof fetch
  now?: () => Date
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Rate limiting: 10 submissions per 15 minutes per IP
const RATE_LIMIT = 10
const RATE_WINDOW_MS = 15 * 60 * 1000

// A builder enquiry carries pictures of the board, so it is far bigger than any other form's. This is well above what
// the builder sends (about 0.5 MB) and far below what would be a problem to hold in memory.
const MAX_BODY_BYTES = 4_000_000
// The builder's description of a board is about 5,000 characters.
const MAX_SHEET_CHARS = 40_000

// Allowed fields for pjd_leads table
const ALLOWED_FIELDS = new Set([
  'name', 'email', 'phone', 'interest', 'message', 'source',
  'board_type', 'height_cm', 'weight_kg', 'wave_type',
  'length_board', 'width_board', 'thickness_board',
  'fin_setup', 'glass_job', 'notes', 'ad_keyword',
])

// Per-field length caps. Without these the table accepts arbitrarily large
// strings, so a single request could write megabytes.
const MAX_LENGTHS: Record<string, number> = {
  name: 120,
  email: 254, // RFC 5321 maximum
  phone: 32,
  interest: 40,
  message: 5000,
  source: 40,
  board_type: 40,
  height_cm: 10,
  weight_kg: 10,
  wave_type: 40,
  length_board: 20,
  width_board: 20,
  thickness_board: 20,
  fin_setup: 60,
  glass_job: 60,
  notes: 5000,
  ad_keyword: 80,
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// Strip control characters, which have no business in a lead and are the usual
// vehicle for log injection and header smuggling. Newlines and tabs survive in
// free-text fields; everything else is collapsed to a space.
function stripControl(value: string, allowNewlines: boolean): string {
  const pattern = allowNewlines
    ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
    : /[\u0000-\u001F\u007F]/g
  return value.replace(pattern, ' ')
}

function sanitise(key: string, value: string): string {
  const freeText = key === 'message' || key === 'notes'
  let cleaned = stripControl(value, freeText).trim()
  if (key === 'phone') cleaned = normalisePhone(cleaned)
  const cap = MAX_LENGTHS[key] ?? 200
  return cleaned.length > cap ? cleaned.slice(0, cap) : cleaned
}

// Structural phone check only. The browser does the real validation with full
// libphonenumber metadata and submits E.164; this is the backstop that keeps
// junk ("n/a", prose, 500 characters of padding) out of the table when that
// layer is bypassed or fails to load. Deliberately not country-aware: the
// server has no metadata, and guessing here would reject valid numbers.
// "+27 082 960 9353" keeps the national trunk zero, which is invalid in E.164
// but is how most people write their own number. Drop it so what we store is
// actually dialable. The browser normalises this too; this covers the path
// where the validation script was blocked and raw text arrived.
function normalisePhone(phone: string): string {
  return phone.replace(/[\s().\u2010-\u2015-]/g, '').replace(/^\+270/, '+27')
}

// Deliberately structural only. Country-aware length rules live in the browser
// where there is full metadata; duplicating them here without that metadata
// rejected real numbers (a 10-digit 0861 UAN, for one), and turning away a
// paying customer costs more than storing an occasional bad number.
function isValidPhone(phone: string): boolean {
  // Lower bound is 4, not 7. Several territories have national numbers shorter
  // than seven digits (Greenland, Faroe Islands, Tokelau, Tuvalu and others),
  // and a 7 minimum rejected all of them whenever raw text reached us because
  // the browser validation had not loaded. Upper bound is the E.164 maximum.
  return /^\+?[0-9]{4,15}$/.test(normalisePhone(phone))
}

export function createHandler(deps: Deps): (req: Request) => Promise<Response> {
  const http = deps.http ?? fetch
  const clock = deps.now ?? (() => new Date())
  const rateLimitMap = new Map<string, { count: number; resetAt: number }>()

  // The key the workflow asks for (notify.ts). Read from the table once and kept for as long as this copy of the
  // function lives.
  let webhookKey: string | null = null
  const leadWebhookKey = async (fresh: boolean): Promise<string | null> => {
    if (webhookKey && !fresh) return webhookKey
    const { data, error } = await deps.db.from('pjd_secrets').select('value').eq('name', 'lead_webhook_key').maybeSingle()
    if (error || typeof data?.value !== 'string' || !data.value) {
      console.error('The lead webhook key could not be read:', error?.message ?? 'no row')
      return null
    }
    webhookKey = data.value
    return webhookKey
  }

  // The logo for the spec sheet, fetched from the site the first time a sheet is made and kept after that. A sheet
  // made while the site cannot be reached has the name written out instead.
  let logoBytes: Uint8Array | null = null
  const logo = async (): Promise<Uint8Array | null> => {
    if (logoBytes || !deps.logoUrl) return logoBytes
    try {
      const res = await http(deps.logoUrl, { signal: AbortSignal.timeout(4000) })
      const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : null
      if (!res.ok) await res.body?.cancel().catch(() => {})
      if (bytes && bytes.length > 0 && bytes.length < 400_000) logoBytes = bytes
    } catch {
      // No logo this time.
    }
    return logoBytes
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeaders })
    }

    if (req.method !== 'POST') {
      return new Response(
        JSON.stringify({ error: 'Method not allowed' }),
        { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Refuse a body far bigger than any form sends before reading it.
    if (Number(req.headers.get('content-length') ?? '0') > MAX_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: 'That is too much to send in one go. Please try again, or call Paul on +27 82 960 9353.' }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Rate limit by IP
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const now = Date.now()
    const entry = rateLimitMap.get(ip)
    if (entry && now < entry.resetAt) {
      if (entry.count >= RATE_LIMIT) {
        return new Response(
          JSON.stringify({ error: 'Too many submissions. Please try again later or call Paul directly at +27 82 960 9353.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      entry.count++
    } else {
      rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    }

    try {
      const body = await req.json()

      // Sanitise BEFORE validating, so the value that gets checked is the value
      // that gets stored. Checking raw and storing cleaned let a name of pure
      // control characters pass the non-empty gate and insert as an empty string,
      // and rejected a pasted email that merely had a trailing space.
      const cleanName = typeof body.name === 'string' ? sanitise('name', body.name) : ''
      const cleanEmail = typeof body.email === 'string' ? sanitise('email', body.email).toLowerCase() : ''

      // Validate required fields
      if (!cleanName) {
        return new Response(
          JSON.stringify({ error: 'Name is required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        return new Response(
          JSON.stringify({ error: 'A valid email address is required.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Phone is optional, but a present one must be structurally plausible.
      // No String() coercion: a crafted object with a throwing toString would
      // turn a bad request into a 500.
      if (body.phone !== undefined && body.phone !== null) {
        if (typeof body.phone !== 'string' || (body.phone.trim().length > 0 && !isValidPhone(body.phone))) {
          return new Response(
            JSON.stringify({ error: 'That phone number does not look right. Include the country code, or leave the field empty.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      }

      // Build sanitised payload: only known fields get through
      const payload: Record<string, string | null> = {}
      for (const [key, value] of Object.entries(body)) {
        if (ALLOWED_FIELDS.has(key)) {
          const cleaned = typeof value === 'string' ? sanitise(key, value) : ''
          payload[key] = cleaned.length > 0 ? cleaned : null
        }
      }

      // The ad keyword has its own shape (adKeyword.ts): anything else becomes nothing rather than a refused lead.
      if ('ad_keyword' in payload) payload.ad_keyword = adKeyword(body.ad_keyword)

      // Ensure required fields aren't nulled out
      payload.name = cleanName
      payload.email = cleanEmail

      // Insert using service role key (bypasses RLS)
      const { data, error } = await deps.db
        .from('pjd_leads')
        .insert([payload])
        .select('id')

      if (error) {
        console.error('Supabase insert error:', error)
        return new Response(
          JSON.stringify({ error: 'Failed to submit. Please try again or call Paul at +27 82 960 9353.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const leadId = data?.[0]?.id

      const lead = { ...payload, id: leadId }

      // An enquiry from the 3D builder gets a spec sheet: a PDF of the board that goes to Paul with the email, and back
      // to the customer to keep. It is made here, from the description and pictures the page sent (specSheet.ts decides
      // what of those it will use, and says why the page is never allowed to send a PDF of its own). The enquiry is
      // saved by now, so if the sheet cannot be made the enquiry simply goes without one.
      let sheet: { bytes: Uint8Array; name: string } | null = null
      if ((payload.source ?? '').startsWith('website_builder')) {
        try {
          const { buildSpecSheet } = await import('./specSheet.ts')
          const described = JSON.stringify(body.spec_sheet ?? null).length <= MAX_SHEET_CHARS ? body.spec_sheet : undefined
          sheet = await buildSpecSheet({ lead, sheet: described, images: body.spec_images, logo: await logo(), now: clock() })
        } catch (err) {
          console.error(`Lead ${leadId}: the spec sheet could not be made`, err)
        }
      }
      const pdf = sheet ? encodeBase64(sheet.bytes) : null

      // Tell the n8n workflow, which emails Paul. The lead is saved by now, so a failure here is logged and the visitor
      // still gets their thank-you.
      await notifyWorkflow(deps.webhookUrl, pdf ? { ...lead, pdf_base64: pdf, pdf_name: sheet!.name } : lead, leadWebhookKey, http)

      return new Response(
        JSON.stringify({ success: true, id: leadId, ...(pdf ? { spec_pdf: pdf, spec_pdf_name: sheet!.name } : {}) }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )

    } catch (err) {
      console.error('Submit lead error:', err)
      return new Response(
        JSON.stringify({ error: 'Something went wrong. Please try again.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
  }
}
