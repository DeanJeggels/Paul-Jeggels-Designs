// Run with: deno test -A --node-modules-dir=none supabase/functions/submit-lead/
// (the flag lets Deno fetch pdf-lib itself; without it Deno looks in the site's node_modules and does not find it)
import { assert, assertEquals } from 'jsr:@std/assert@1'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'
import { buildSpecSheet, cleanImages, cleanSheet, designLink, jpegSize, sheetFromLead } from './specSheet.ts'
// The builder's own code, so these tests break if the page and this function stop agreeing on the sheet's shape.
import { buildSheet } from '../../../src/builder/specSheet.js'
import { defaultState, LOOKS, withModel } from '../../../src/builder/design.js'
import { measure } from '../../../src/builder/geometry.js'
import { leadFields } from '../../../src/builder/share.js'
import { MODEL_ORDER } from '../../../src/builder/models.js'

// A real JPEG to stand in for the board pictures: the site's own logo file, 500 x 500.
const jpeg = await Deno.readFile(new URL('../../../public/images/pjd_logo.jpg', import.meta.url))
const dataUrl = `data:image/jpeg;base64,${encodeBase64(jpeg)}`
const pictures = { view: dataUrl, deck: dataUrl, bottom: dataUrl, drawing: dataUrl, fins: dataUrl }

// deno-lint-ignore no-explicit-any
function sample(model = 'fish'): { lead: Record<string, string>; sheet: any } {
  const look = LOOKS.find((l: { id: string }) => l.id === 'retro')!
  const state = { ...withModel(defaultState(), model), deck: look.deck, pinline: { on: true, color: '#22366e' }, name: 'Shaped for Dean' }
  const measures = measure(state)
  const surfer = { height: '180', weight: '78', level: 'a few years', waves: 'point_break', notes: 'Mostly Supers and Point.' }
  return {
    lead: { id: '3f9c2b7e-1a5d-4c1e-9f00-8d2e6b1a7c55', name: 'Sam Surfer', email: 'sam@example.com', phone: '+27821234567', source: 'website_builder', ...leadFields(state, measures, { notes: 'Mostly Supers and Point.' }) },
    sheet: buildSheet(state, measures, surfer, null),
  }
}

Deno.test('a JPEG is recognised by its own header, and nothing else is', () => {
  assertEquals(jpegSize(jpeg), { width: 500, height: 500 })
  assertEquals(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null) // a PNG
  assertEquals(jpegSize(new TextEncoder().encode('%PDF-1.7 not a picture at all')), null)
  assertEquals(jpegSize(jpeg.slice(0, 8)), null)
  assertEquals(jpegSize(new Uint8Array(0)), null)
})

Deno.test('only real JPEGs under known names get through as pictures', () => {
  assertEquals([...cleanImages(pictures).keys()], ['view', 'deck', 'bottom', 'drawing', 'fins'])
  assertEquals(cleanImages({ view: encodeBase64(jpeg) }).size, 1) // bare base64 is fine too
  const refused = cleanImages({
    view: `data:image/png;base64,${encodeBase64(jpeg)}`, // says it is something else
    deck: 'data:image/jpeg;base64,!!!not base64!!!',
    bottom: `data:image/jpeg;base64,${encodeBase64(new TextEncoder().encode('%PDF-1.7 a PDF dressed as a picture'))}`,
    drawing: 12345,
    fins: 'x'.repeat(2_000_000), // far too big
    evil: dataUrl, // not a name the sheet knows
  })
  assertEquals(refused.size, 0)
  for (const junk of [null, undefined, 'text', 42, []]) assertEquals(cleanImages(junk).size, 0)
})

Deno.test('the description of the board is cut down to what the sheet will draw', () => {
  const cleaned = cleanSheet({
    title: 'T'.repeat(500),
    blocks: [
      { t: 'h', text: 'Deck' },
      { t: 'rows', cols: 2, rows: [['Length', '6\'0"'], ['', 'no label'], ['No value', ''], 'not a row', ['L'.repeat(200), 'V'.repeat(2000)]] },
      { t: 'colors', items: [{ label: 'Rails', name: 'Navy', hex: '#22366E' }, { label: 'Bad', name: 'x', hex: 'red' }, { label: 'Clear one', name: 'Clear', hex: 'clear' }, { label: 'Script', name: 'x', hex: '#12345<' }] },
      { t: 'table', head: ['A', 'B'], rows: [['1', '2'], ['only one cell'], [3, 4]] },
      { t: 'img', key: 'deck', caption: 'ok' },
      { t: 'img', key: '../../etc/passwd', caption: 'no' },
      { t: 'p', text: 'line one\nline two\u0000\u0007' },
      { t: 'script', text: 'alert(1)' },
      { t: 'break' },
      null,
      'text',
    ],
  })!
  assertEquals(cleaned.title.length, 160)
  assertEquals(cleaned.blocks.map((b) => b.t), ['h', 'rows', 'colors', 'table', 'img', 'p', 'break'])
  const [, rows, colors, table, , p] = cleaned.blocks
  assert(rows.t === 'rows' && colors.t === 'colors' && table.t === 'table' && p.t === 'p')
  assertEquals(rows.rows.length, 2)
  assertEquals([rows.rows[1][0].length, rows.rows[1][1].length], [60, 300])
  assertEquals(colors.items.map((c) => c.hex), ['#22366e', 'clear'])
  assertEquals(table.rows, [['1', '2']])
  assertEquals(p.text, 'line one line two')
  for (const junk of [null, 'x', 5, {}, { blocks: 'no' }, { blocks: [] }, { blocks: [{ t: 'nothing' }] }]) assertEquals(cleanSheet(junk), null)
  // More blocks than any real sheet has are simply dropped.
  assertEquals(cleanSheet({ blocks: Array.from({ length: 500 }, () => ({ t: 'p', text: 'x' })) })!.blocks.length, 60)
})

Deno.test('nothing the builder writes is cut or dropped: the page and this function agree on the sheet', () => {
  const art = { name: 'my-logo.png', side: 'bottom', x: 0.4, y: -0.3, size: 0.6, rot: 45, blend: false }
  for (const model of MODEL_ORDER) {
    for (const look of LOOKS) {
      const state = { ...withModel(defaultState(), model), deck: look.deck, bottom: { same: false, ...look.deck, end: 'tail' }, pinline: { on: true, color: '#a1b2c3' }, name: 'W'.repeat(28) }
      const sheet = buildSheet(state, measure(state), { height: '180', weight: '78', level: 'most of my life', waves: 'all', notes: 'n'.repeat(1900) }, art)
      assert(JSON.stringify(sheet).length < 40_000, `${model}/${look.id}: ${JSON.stringify(sheet).length} characters`)
      assertEquals(cleanSheet(sheet), sheet, `${model}/${look.id}`)
    }
  }
})

Deno.test('only a link back to the builder on the real site is made clickable', () => {
  const good = 'https://pauljeggelsdesigns.co.za/builder/?m=fish&l=68&w=20.75&d=bands-e2572b.f2c14e.x-45-3-n&n=Shaped+for+Dean%21'
  assertEquals(designLink({ notes: `Board: Fish.\nOpen this design: ${good}` }), good)
  for (const bad of [
    'https://evil.example/builder/?m=fish',
    'https://pauljeggelsdesigns.co.za.evil.example/builder/?m=fish',
    'http://pauljeggelsdesigns.co.za/builder/?m=fish',
    'https://pauljeggelsdesigns.co.za/builder/?m=fish"onclick="x',
    'javascript:alert(1)',
    'https://pauljeggelsdesigns.co.za/other/?m=fish',
  ]) assertEquals(designLink({ notes: `Open this design: ${bad}` }), null, bad)
  assertEquals(designLink({ notes: null }), null)
})

Deno.test('every shape makes a sheet that is a real PDF, with the pictures in it', async () => {
  for (const model of MODEL_ORDER) {
    const { lead, sheet } = sample(model)
    const out = await buildSpecSheet({ lead, sheet, images: pictures, logo: jpeg, now: new Date('2026-12-01T10:30:00Z') })
    assertEquals(new TextDecoder().decode(out.bytes.slice(0, 5)), '%PDF-')
    assertEquals(out.name, 'PJD-board-spec-Sam-Surfer-2026-12-01.pdf')
    const doc = await PDFDocument.load(out.bytes)
    assertEquals(doc.getPageCount(), out.pages)
    assert(out.pages >= 3 && out.pages <= 6, `${model}: ${out.pages} pages`)
    assert(out.bytes.length > 5 * jpeg.length, `${model}: the five pictures should be inside`)
    assertEquals(doc.getTitle(), `Board spec: ${sheet.title}`)
  }
})

Deno.test('with no pictures and no description there is still a sheet, made from the enquiry itself', async () => {
  const { lead } = sample()
  const plain = sheetFromLead(lead)
  assert(plain.title.startsWith('Fish 5\'8"'))
  assert(plain.blocks.some((b) => b.t === 'rows' && b.rows.some(([label]) => label === 'As drawn')))
  const out = await buildSpecSheet({ lead })
  assertEquals(new TextDecoder().decode(out.bytes.slice(0, 5)), '%PDF-')
  assertEquals(out.pages, 1)
  // Rubbish in place of the description and the pictures falls back the same way.
  const junk = await buildSpecSheet({ lead, sheet: { blocks: 'x' }, images: { view: 'nope' }, logo: new Uint8Array([1, 2, 3]) })
  assertEquals(junk.pages, 1)
})

Deno.test('text a standard PDF font cannot print does not stop a sheet being made', async () => {
  const { lead, sheet } = sample()
  const odd = { ...lead, name: 'Zoë 🏄 Łukasz 山田', notes: `Board: Fish.\nFrom the customer: ${'wave '.repeat(900)} 🌊` }
  sheet.blocks.push({ t: 'p', text: 'Ünïcödé ✓ ‮ reversed \u0000' }, { t: 'rows', rows: [['Emoji', '🤙'.repeat(50)], ['Long', 'x'.repeat(300)]] })
  const out = await buildSpecSheet({ lead: odd, sheet, images: pictures })
  assertEquals((await PDFDocument.load(out.bytes)).getPageCount(), out.pages)
  assert(/^PJD-board-spec-[A-Za-z0-9-]+-\d{4}-\d{2}-\d{2}\.pdf$/.test(out.name), out.name)
  // A name with nothing printable in it still gives a file name.
  assert((await buildSpecSheet({ lead: { ...lead, name: '山田' } })).name.startsWith('PJD-board-spec-customer-'))
})
