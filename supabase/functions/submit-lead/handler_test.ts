// The whole request, start to finish, against stand-ins for the database, the n8n workflow and the site.
// Run with: deno test -A --node-modules-dir=none supabase/functions/submit-lead/
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'
import { createHandler } from './handler.ts'

const WEBHOOK = 'https://n8n.test/webhook/lead'
const LOGO = 'https://site.test/logo.jpg'
const jpeg = await Deno.readFile(new URL('../../../public/images/pjd_logo.jpg', import.meta.url))
const picture = `data:image/jpeg;base64,${encodeBase64(jpeg)}`

// deno-lint-ignore no-explicit-any
type Json = Record<string, any>

function world({ key = 'the-key', workflow = [200] as Array<number | Error>, insertError = false } = {}) {
  const saved: Json[] = []
  const posts: { key: string | null; body: Json }[] = []
  const db = {
    from(table: string) {
      if (table === 'pjd_leads') {
        return { insert: (rows: Json[]) => ({ select: () => {
          if (insertError) return Promise.resolve({ data: null, error: { message: 'boom' } })
          saved.push(rows[0])
          return Promise.resolve({ data: [{ id: `lead-${saved.length}` }], error: null })
        } }) }
      }
      if (table === 'pjd_secrets') {
        return { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: key ? { value: key } : null, error: null }) }) }) }
      }
      throw new Error(`unexpected table ${table}`)
    },
  }
  const http = ((url: string | URL | Request, init?: RequestInit) => {
    if (String(url) === LOGO) return Promise.resolve(new Response(jpeg, { status: 200 }))
    const headers = new Headers(init?.headers)
    posts.push({ key: headers.get('x-pjd-key'), body: JSON.parse(String(init?.body)) })
    const next = workflow[Math.min(posts.length - 1, workflow.length - 1)]
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(new Response('{}', { status: next }))
  }) as typeof fetch
  const handle = createHandler({ db, webhookUrl: WEBHOOK, logoUrl: LOGO, http, now: () => new Date('2026-12-01T10:30:00Z') })
  const send = async (body: unknown, init: { method?: string; ip?: string; headers?: Record<string, string> } = {}) => {
    const res = await handle(new Request('https://fn.test/submit-lead', {
      method: init.method ?? 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': init.ip ?? '10.0.0.1', ...init.headers },
      body: init.method === 'GET' || init.method === 'OPTIONS' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }))
    const text = await res.text()
    let json: Json = {}
    try { json = JSON.parse(text) } catch { /* not JSON */ }
    return { status: res.status, json, text, cors: res.headers.get('access-control-allow-origin') }
  }
  return { saved, posts, send }
}

const contact = { name: '  Sam Surfer ', email: ' Sam@Example.com ', phone: '+27 082 960 9353', interest: 'repair', message: 'Ding on the rail.', source: 'website_inline' }
const board = {
  name: 'Sam Surfer', email: 'sam@example.com', interest: 'custom', board_type: 'fish', length_board: '5\'8"', width_board: '20 3/4"', thickness_board: '2 1/2"',
  fin_setup: 'Quad (4 fins), Futures', glass_job: "Paul's recommendation", height_cm: '180', weight_kg: '78', wave_type: 'point_break',
  message: '3D builder design: Fish 5\'8" x 20 3/4" x 2 1/2", 33.3 L, fish tail, quad',
  notes: 'Board: Fish.\nDeck: Tint (colour teal).\nOpen this design: https://pauljeggelsdesigns.co.za/builder/?m=fish&l=68',
  source: 'website_builder_ad', ad_keyword: 'custom surfboards',
}
const sheet = { title: 'Fish 5\'8"', blocks: [{ t: 'img', key: 'view', caption: 'The board.' }, { t: 'h', text: 'Deck' }, { t: 'colors', items: [{ label: 'Colour', name: 'Teal', hex: '#1f8a9c' }] }] }

Deno.test('an ordinary enquiry is tidied, saved and passed to the workflow with the key', async () => {
  const w = world()
  const res = await w.send({ ...contact, spec_sheet: sheet, hacker_field: 'x' })
  assertEquals([res.status, res.json, res.cors], [200, { success: true, id: 'lead-1' }, '*'])
  assertEquals(w.saved, [{ name: 'Sam Surfer', email: 'sam@example.com', phone: '+27829609353', interest: 'repair', message: 'Ding on the rail.', source: 'website_inline' }])
  assertEquals(w.posts, [{ key: 'the-key', body: { ...w.saved[0], id: 'lead-1' } }])
})

Deno.test('a board from the builder gets a spec sheet: to the workflow for Paul, and back to the customer', async () => {
  const w = world()
  const res = await w.send({ ...board, spec_sheet: sheet, spec_images: { view: picture, deck: picture } })
  assertEquals(res.status, 200)
  assertEquals(res.json.spec_pdf_name, 'PJD-board-spec-Sam-Surfer-2026-12-01.pdf')
  assert(res.json.spec_pdf.startsWith('JVBERi0'), 'the customer gets a PDF back') // "%PDF-" in base64
  assert(res.json.spec_pdf.length > encodeBase64(jpeg).length, 'with the picture inside')
  // What is saved is the enquiry only: no pictures, no sheet.
  assertEquals(Object.keys(w.saved[0]).sort(), Object.keys(board).sort())
  assertEquals(w.saved[0].source, 'website_builder_ad')
  // The workflow gets the same enquiry plus the same file.
  assertEquals(w.posts.length, 1)
  const { pdf_base64, pdf_name, ...rest } = w.posts[0].body
  assertEquals(rest, { ...w.saved[0], id: 'lead-1' })
  assertEquals([pdf_base64, pdf_name], [res.json.spec_pdf, res.json.spec_pdf_name])
})

Deno.test('a builder enquiry with rubbish for a sheet and pictures still goes, with a plain sheet', async () => {
  const w = world()
  for (const extra of [{}, { spec_sheet: 'x', spec_images: 7 }, { spec_sheet: { blocks: [{ t: 'p', text: 'y'.repeat(60_000) }] }, spec_images: { view: 'data:text/html;base64,PGI+' } }]) {
    const res = await w.send({ ...board, ...extra })
    assertEquals(res.status, 200)
    assert(res.json.spec_pdf.startsWith('JVBERi0'))
  }
  assertEquals(w.saved.length, 3)
})

Deno.test('other forms get no spec sheet', async () => {
  const w = world()
  const res = await w.send({ ...board, source: 'website_quiz', spec_sheet: sheet, spec_images: { view: picture } })
  assertEquals(res.json, { success: true, id: 'lead-1' })
  assertEquals('pdf_base64' in w.posts[0].body, false)
})

Deno.test('the enquiry is safe whatever the workflow does', async () => {
  for (const workflow of [[500], [404], [401, 401], [new TypeError('network down')]]) {
    const w = world({ workflow })
    const res = await w.send(contact)
    assertEquals([res.status, res.json.success, w.saved.length], [200, true, 1])
  }
  // A refused key is read again and the post tried once more.
  const w = world({ workflow: [401, 200] })
  await w.send(contact)
  assertEquals(w.posts.length, 2)
  // With no key in the table the post still goes, and the workflow will refuse it.
  const none = world({ key: '' })
  await none.send(contact)
  assertEquals(none.posts[0].key, null)
})

Deno.test('what must be refused is refused, and nothing is saved or sent', async () => {
  const w = world()
  assertEquals((await w.send({ ...contact, name: ' \u0007 ' })).json.error, 'Name is required.')
  assertEquals((await w.send({ ...contact, email: 'not-an-email' })).status, 400)
  assertEquals((await w.send({ ...contact, phone: 'call me maybe' })).status, 400)
  assertEquals((await w.send({ ...contact, phone: { toString() { throw new Error('x') } } })).status, 400)
  assertEquals((await w.send('{not json')).status, 500)
  assertEquals((await w.send(null, { method: 'GET' })).status, 405)
  assertEquals((await w.send(contact, { headers: { 'content-length': '9000000' } })).status, 413)
  const options = await w.send(null, { method: 'OPTIONS' })
  assertEquals([options.status, options.text], [200, 'ok'])
  assertEquals([w.saved.length, w.posts.length], [0, 0])
  // The database refusing the row is an error to the visitor, and the workflow hears nothing.
  const broken = world({ insertError: true })
  assertEquals((await broken.send(contact)).status, 500)
  assertEquals(broken.posts.length, 0)
})

Deno.test('one address gets ten enquiries in fifteen minutes, then is asked to wait', async () => {
  const w = world()
  for (let i = 0; i < 10; i++) assertEquals((await w.send(contact, { ip: '10.9.9.9' })).status, 200)
  assertEquals((await w.send(contact, { ip: '10.9.9.9' })).status, 429)
  assertEquals((await w.send(contact, { ip: '10.9.9.10' })).status, 200)
  assertEquals(w.saved.length, 11)
})
