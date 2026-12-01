// Builds the board spec sheet: the PDF that goes to Paul with an enquiry from the 3D builder.
//
// The builder's page describes the board (a list of blocks: headings, label and value rows, colours with their codes,
// small tables, pictures) and this file sets that out on A4. The page never sends a PDF of its own. Whatever arrives
// is cut down to plain text of bounded length, colour codes that are colour codes and pictures that really are JPEGs,
// and every byte of the file's structure is written here. So a stranger posting to the form can put odd words in a
// spec sheet, as they can in any enquiry, but cannot hand Paul a file of their own making.
//
// Standard PDF fonts only (Helvetica), which cover Western European letters. Anything else prints as "?"; the email
// that carries the sheet still has the text as typed.
import { decodeBase64 } from 'jsr:@std/encoding@1/base64'
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, PDFString, rgb, StandardFonts } from 'npm:pdf-lib@1.17.1'

export type Lead = Record<string, string | null | undefined>

type Block =
  | { t: 'h'; text: string }
  | { t: 'rows'; rows: [string, string][]; cols: 1 | 2 }
  | { t: 'colors'; items: { label: string; name: string; hex: string }[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'img'; key: string; caption: string }
  | { t: 'p'; text: string }
  | { t: 'break' }

export type Sheet = { title: string; blocks: Block[] }

export const IMAGE_KEYS = ['view', 'deck', 'bottom', 'drawing', 'fins']
const MAX_IMAGE_BYTES = 700_000
const MAX_IMAGES_TOTAL = 2_600_000
const HEX = /^#[0-9a-f]{6}$/i

// The only link the sheet will make clickable: one back to the builder on the real site.
export const DESIGN_LINK = /^https:\/\/pauljeggelsdesigns\.co\.za\/builder\/\?[A-Za-z0-9=&.+%~_-]{1,900}$/

// One line of plain text, cut to length.
const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : ''

/** The builder's description of the board, cut down to what this file will draw. Null if there is nothing usable. */
export function cleanSheet(raw: unknown): Sheet | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.blocks)) return null
  const blocks: Block[] = []
  for (const b of r.blocks.slice(0, 60)) {
    if (!b || typeof b !== 'object') continue
    const o = b as Record<string, unknown>
    if (o.t === 'h') {
      const text = str(o.text, 80)
      if (text) blocks.push({ t: 'h', text })
    } else if (o.t === 'rows') {
      const rows = (Array.isArray(o.rows) ? o.rows : []).slice(0, 30)
        .map((row): [string, string] => (Array.isArray(row) ? [str(row[0], 60), str(row[1], 300)] : ['', '']))
        .filter(([label, value]) => label && value)
      if (rows.length) blocks.push({ t: 'rows', rows, cols: o.cols === 2 ? 2 : 1 })
    } else if (o.t === 'colors') {
      const items = (Array.isArray(o.items) ? o.items : []).slice(0, 8)
        .map((it) => {
          const c = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>
          const hex = c.hex === 'clear' ? 'clear' : typeof c.hex === 'string' && HEX.test(c.hex) ? c.hex.toLowerCase() : ''
          return { label: str(c.label, 40), name: str(c.name, 40), hex }
        })
        .filter((it) => it.label && it.hex)
      if (items.length) blocks.push({ t: 'colors', items })
    } else if (o.t === 'table') {
      const head = (Array.isArray(o.head) ? o.head : []).slice(0, 6).map((c) => str(c, 28))
      const rows = (Array.isArray(o.rows) ? o.rows : []).slice(0, 18)
        .map((row) => (Array.isArray(row) ? row : []).slice(0, head.length).map((c) => str(c, 28)))
        .filter((row) => row.length === head.length && row.some(Boolean))
      if (head.length >= 2 && head.every(Boolean) && rows.length) blocks.push({ t: 'table', head, rows })
    } else if (o.t === 'img') {
      if (typeof o.key === 'string' && IMAGE_KEYS.includes(o.key)) blocks.push({ t: 'img', key: o.key, caption: str(o.caption, 110) })
    } else if (o.t === 'p') {
      const text = str(o.text, 2000)
      if (text) blocks.push({ t: 'p', text })
    } else if (o.t === 'break') {
      blocks.push({ t: 'break' })
    }
  }
  return blocks.length ? { title: str(r.title, 160), blocks } : null
}

// Width and height from a JPEG's frame header, or null if the bytes are not a JPEG this file will carry.
export function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 12 || b[0] !== 0xff || b[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xff) { i++; continue } // padding between segments
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
    if (marker === 0xd9 || marker === 0xda) return null // picture data before any frame header
    const length = (b[i + 2] << 8) | b[i + 3]
    if (length < 2) return null
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (frame) {
      const height = (b[i + 5] << 8) | b[i + 6]
      const width = (b[i + 7] << 8) | b[i + 8]
      const channels = b[i + 9]
      return channels === 1 || channels === 3 ? { width, height } : null
    }
    i += 2 + length
  }
  return null
}

/** The pictures the page sent, keeping only real JPEGs of a sane size. */
export function cleanImages(raw: unknown): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>()
  if (!raw || typeof raw !== 'object') return out
  let total = 0
  for (const key of IMAGE_KEYS) {
    const v = (raw as Record<string, unknown>)[key]
    if (typeof v !== 'string' || v.length > MAX_IMAGE_BYTES * 1.4) continue
    const prefix = 'data:image/jpeg;base64,'
    if (v.startsWith('data:') && !v.startsWith(prefix)) continue
    let bytes: Uint8Array
    try {
      bytes = decodeBase64(v.startsWith(prefix) ? v.slice(prefix.length) : v)
    } catch {
      continue
    }
    if (bytes.length > MAX_IMAGE_BYTES || total + bytes.length > MAX_IMAGES_TOTAL) continue
    const size = jpegSize(bytes)
    if (!size || size.width < 16 || size.height < 16 || size.width > 3200 || size.height > 3200) continue
    out.set(key, bytes)
    total += bytes.length
  }
  return out
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** A plain sheet made from the enquiry's own fields, for a page that sent no description of the board. */
export function sheetFromLead(lead: Lead): Sheet {
  const rows = (pairs: [string, string | null | undefined][]): [string, string][] =>
    pairs.filter((p): p is [string, string] => !!p[1])
  const blocks: Block[] = []
  const board = rows([
    ['Shape', lead.board_type ? sentence(lead.board_type) : null],
    ['Length', lead.length_board],
    ['Width', lead.width_board],
    ['Thickness', lead.thickness_board],
    ['Fin set-up', lead.fin_setup],
    ['Glass job', lead.glass_job],
  ])
  if (board.length) blocks.push({ t: 'h', text: 'Board' }, { t: 'rows', rows: board, cols: 2 })
  const surfer = rows([
    ['Height', lead.height_cm ? `${lead.height_cm} cm` : null],
    ['Weight', lead.weight_kg ? `${lead.weight_kg} kg` : null],
    ['Waves', lead.wave_type ? lead.wave_type.replace(/_/g, ' ') : null],
  ])
  if (surfer.length) blocks.push({ t: 'h', text: 'Surfer' }, { t: 'rows', rows: surfer, cols: 2 })
  // The note is one "Label: value." line per detail. The link line is drawn by the sheet itself.
  const details: [string, string][] = []
  const loose: string[] = []
  for (const line of (lead.notes ?? '').split('\n').map((l) => str(l, 600)).filter(Boolean)) {
    if (line.startsWith('Open this design:')) continue
    const at = line.indexOf(': ')
    if (at > 0 && at <= 32) details.push([line.slice(0, at), line.slice(at + 2)])
    else loose.push(line)
  }
  if (details.length) blocks.push({ t: 'h', text: 'Details' }, { t: 'rows', rows: details.slice(0, 30), cols: 1 })
  for (const text of loose.slice(0, 6)) blocks.push({ t: 'p', text })
  const title = (lead.message ?? '').replace(/^3D builder design:\s*/, '') || 'Custom board'
  return { title: str(title, 160), blocks }
}

/** The link back to the builder, taken from the end of the note. Null unless it points at the real site. */
export function designLink(lead: Lead): string | null {
  const m = (lead.notes ?? '').match(/^Open this design: (\S+)\s*$/m)
  return m && DESIGN_LINK.test(m[1]) ? m[1] : null
}

const A4: [number, number] = [595.28, 841.89]
const M = 42 // page margin
const W = A4[0] - 2 * M
const FOOT = 26 // room kept for the footer
const INK = rgb(0.11, 0.1, 0.09)
const GREY = rgb(0.42, 0.4, 0.38)
const RULE = rgb(0.84, 0.82, 0.79)
const SHADE = rgb(0.955, 0.945, 0.925)
const TEAL = rgb(0.055, 0.455, 0.565)
const IMAGE_HEIGHT: Record<string, number> = { view: 215, deck: 150, bottom: 150, drawing: 290, fins: 215 }

export type SheetInput = {
  lead: Lead
  sheet?: unknown
  images?: unknown
  logo?: Uint8Array | null
  now?: Date
}

/** The spec sheet as PDF bytes, with a file name for it. */
export async function buildSpecSheet(input: SheetInput): Promise<{ bytes: Uint8Array; name: string; pages: number }> {
  const { lead } = input
  const now = input.now ?? new Date()
  const sheet = cleanSheet(input.sheet) ?? sheetFromLead(lead)
  const images = cleanImages(input.images)
  const link = designLink(lead)

  const pdf = await PDFDocument.create()
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const known = new Set(regular.getCharacterSet())
  // Only what Helvetica can print. A stray character must never stop a sheet being made.
  const safe = (s: string) => Array.from(s).map((ch) => (known.has(ch.codePointAt(0)!) ? ch : '?')).join('')

  const embedded = new Map<string, PDFImage>()
  for (const [key, bytes] of images) {
    try {
      embedded.set(key, await pdf.embedJpg(bytes))
    } catch {
      // A JPEG pdf-lib will not take is left out. The rest of the sheet still goes.
    }
  }

  let page: PDFPage = pdf.addPage(A4)
  let y = A4[1] - M
  // While a block is being measured, nothing is drawn and no page is turned: only y moves.
  let measuring = false
  const FULL = A4[1] - 2 * M - FOOT
  const newPage = () => {
    page = pdf.addPage(A4)
    y = A4[1] - M
  }
  const need = (height: number) => {
    if (!measuring && y - height < M + FOOT) newPage()
  }
  const draw = (s: string, x: number, at: number, font: PDFFont, size: number, color = INK) => {
    if (!measuring) page.drawText(safe(s), { x, y: at, size, font, color })
  }
  const line = (x0: number, y0: number, x1: number, y1: number, color = RULE) => {
    if (!measuring) page.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness: 0.6, color })
  }
  const rule = (at: number, color = RULE, x0 = M, x1 = M + W) => line(x0, at, x1, at, color)
  const box = (x: number, at: number, width: number, height: number, color: ReturnType<typeof rgb>, border = false) => {
    if (!measuring) page.drawRectangle({ x, y: at, width, height, color, ...(border ? { borderColor: GREY, borderWidth: 0.6 } : {}) })
  }
  const widthOf = (s: string, font: PDFFont, size: number) => font.widthOfTextAtSize(safe(s), size)
  const wrap = (s: string, font: PDFFont, size: number, max: number): string[] => {
    const lines: string[] = []
    let current = ''
    for (const word of s.split(/\s+/).filter(Boolean)) {
      let w = word
      // A word wider than the column (a web address, say) is cut where it has to be.
      while (widthOf(w, font, size) > max) {
        let n = w.length - 1
        while (n > 1 && widthOf(w.slice(0, n), font, size) > max) n--
        if (current) { lines.push(current); current = '' }
        lines.push(w.slice(0, n))
        w = w.slice(n)
      }
      const next = current ? `${current} ${w}` : w
      if (widthOf(next, font, size) <= max) current = next
      else { lines.push(current); current = w }
    }
    if (current) lines.push(current)
    return lines.length ? lines : ['']
  }

  // ── Header ────────────────────────────────────────────────────────────────
  const stamp = new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Johannesburg' }).format(now)
  const ref = typeof lead.id === 'string' && lead.id ? lead.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() : ''
  let logoDrawn = false
  if (input.logo) {
    try {
      // The site's logo file is the mark in the middle third of a white square, so the square can hang over the top
      // margin: white on white does not show.
      const logo = await pdf.embedJpg(input.logo)
      const side = 132
      page.drawImage(logo, { x: M - 4, y: y - side * 0.67, width: side, height: side })
      logoDrawn = true
    } catch {
      // No logo: the name is written instead.
    }
  }
  if (!logoDrawn) draw('PAUL JEGGELS DESIGNS', M, y - 16, bold, 13)
  const right = (s: string, at: number, font: PDFFont, size: number, color = INK) => draw(s, M + W - widthOf(s, font, size), at, font, size, color)
  right('BOARD SPEC SHEET', y - 12, bold, 13)
  right(`${stamp} (SA time)`, y - 26, regular, 8.5, GREY)
  if (ref) right(`Ref ${ref}`, y - 37, regular, 8.5, GREY)
  draw('Paul Jeggels Designs, 15 Dageraad Street, Jeffreys Bay', M, y - 50, regular, 8, GREY)
  y -= 58
  rule(y, INK)
  y -= 22

  // ── Title and who it is from ──────────────────────────────────────────────
  for (const l of wrap(sheet.title || 'Custom board', bold, 15, W)) {
    draw(l, M, y, bold, 15)
    y -= 19
  }
  const from = [lead.name, lead.email, lead.phone].filter(Boolean).join('   |   ')
  if (from) {
    for (const l of wrap(`For ${from}`, regular, 9.5, W)) {
      draw(l, M, y, regular, 9.5, GREY)
      y -= 13
    }
  }
  y -= 6

  // ── Blocks ────────────────────────────────────────────────────────────────
  const heading = (s: string) => {
    y -= 8
    draw(s.toUpperCase(), M, y, bold, 9.5, TEAL)
    y -= 6
    rule(y)
    y -= 14
  }

  const rowsBlock = (rows: [string, string][], cols: 1 | 2) => {
    const gap = 20
    const colW = cols === 2 ? (W - gap) / 2 : W
    const labelW = cols === 2 ? 108 : 132
    for (let i = 0; i < rows.length; i += cols) {
      const cells = rows.slice(i, i + cols).map(([label, value]) => ({
        label: wrap(label, regular, 8.5, labelW - 8),
        value: wrap(value, regular, 10, colW - labelW),
      }))
      const lines = Math.max(...cells.map((c) => Math.max(c.label.length, c.value.length)))
      const height = lines * 12.5 + 5
      need(height)
      cells.forEach((c, k) => {
        const x = M + k * (colW + gap)
        c.label.forEach((l, n) => draw(l, x, y - n * 12.5, regular, 8.5, GREY))
        c.value.forEach((l, n) => draw(l, x + labelW, y - n * 12.5, regular, 10))
        rule(y - height + 9, RULE, x, x + colW)
      })
      y -= height
    }
    y -= 4
  }

  const colorsBlock = (items: { label: string; name: string; hex: string }[]) => {
    const gap = 20
    const colW = (W - gap) / 2
    for (let i = 0; i < items.length; i += 2) {
      need(34)
      items.slice(i, i + 2).forEach((it, k) => {
        const x = M + k * (colW + gap)
        if (it.hex === 'clear') {
          box(x, y - 17, 34, 22, rgb(1, 1, 1), true)
          line(x, y - 17, x + 34, y + 5, GREY)
          draw(it.label, x + 44, y - 3, bold, 9.5)
          draw('Clear. No colour, the foam shows through.', x + 44, y - 15, regular, 8.5, GREY)
        } else {
          const n = parseInt(it.hex.slice(1), 16)
          const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
          box(x, y - 17, 34, 22, rgb(r / 255, g / 255, b / 255), true)
          draw(`${it.label}${it.name ? `: ${it.name}` : ''}`, x + 44, y - 3, bold, 9.5)
          draw(`${it.hex.toUpperCase()}   RGB ${r}, ${g}, ${b}`, x + 44, y - 15, regular, 8.5, GREY)
        }
      })
      y -= 32
    }
    y -= 2
  }

  const tableBlock = (head: string[], rows: string[][]) => {
    const first = W * 0.3
    const rest = (W - first) / (head.length - 1)
    const xOf = (c: number) => (c === 0 ? M : M + first + (c - 1) * rest)
    const row = (cells: string[], font: PDFFont, shade: boolean) => {
      need(16)
      if (shade) box(M, y - 5, W, 15, SHADE)
      cells.forEach((cell, c) => draw(cell, xOf(c) + 5, y - 1, font, 8.8))
      y -= 15
    }
    row(head, bold, true)
    rows.forEach((r) => {
      row(r, regular, false)
      rule(y + 9.5)
    })
    y -= 6
  }

  const imageBlock = (key: string, caption: string) => {
    const img = embedded.get(key)
    if (!img) return
    const k = Math.min(W / img.width, (IMAGE_HEIGHT[key] ?? 200) / img.height)
    const w = img.width * k
    const h = img.height * k
    if (!measuring) page.drawImage(img, { x: M + (W - w) / 2, y: y - h + 8, width: w, height: h })
    y -= h + 3
    if (caption) {
      const c = wrap(caption, regular, 8, W)[0]
      draw(c, M + (W - widthOf(c, regular, 8)) / 2, y, regular, 8, GREY)
      y -= 14
    } else {
      y -= 6
    }
  }

  const paragraph = (s: string) => {
    for (const l of wrap(s, regular, 10, W)) {
      need(14)
      draw(l, M, y, regular, 10)
      y -= 13.5
    }
    y -= 5
  }

  const render = (b: Block) => {
    if (b.t === 'h') heading(b.text)
    else if (b.t === 'rows') rowsBlock(b.rows, b.cols)
    else if (b.t === 'colors') colorsBlock(b.items)
    else if (b.t === 'table') tableBlock(b.head, b.rows)
    else if (b.t === 'img') imageBlock(b.key, b.caption)
    else if (b.t === 'p') paragraph(b.text)
  }
  const heightOf = (b: Block): number => {
    const from = y
    measuring = true
    render(b)
    measuring = false
    const height = from - y
    y = from
    return height
  }

  // Pictures that did not arrive are skipped, so they must not count when a heading looks at what follows it.
  const blocks = sheet.blocks.filter((b) => b.t !== 'img' || embedded.has(b.key))
  blocks.forEach((b, i) => {
    if (b.t === 'break') {
      // Start the next part on a fresh page, unless this one has hardly been used.
      if (A4[1] - M - y > FULL * 0.3) newPage()
      return
    }
    let together = 0
    if (b.t === 'h') {
      // A heading stays with what it heads: all of a picture, a table or a set of colours, or the first rows of a list.
      const next = blocks[i + 1]
      const after = next && next.t !== 'h' && next.t !== 'break' ? heightOf(next) : 0
      together = heightOf(b) + (next?.t === 'rows' || next?.t === 'p' ? Math.min(after, 56) : after)
    } else if (b.t !== 'rows') {
      together = heightOf(b)
    }
    if (together <= FULL) need(together)
    render(b)
  })

  // ── The way back to the 3D board ──────────────────────────────────────────
  if (link) {
    const label = 'Open this board in the 3D builder'
    const address = wrap(link, regular, 7.5, W)
    need(40 + address.length * 9.5)
    y -= 8
    rule(y + 6)
    y -= 12
    draw(label, M, y, bold, 10.5, TEAL)
    const lw = widthOf(label, bold, 10.5)
    line(M, y - 2, M + lw, y - 2, TEAL)
    const annotation = pdf.context.register(pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [M - 2, y - 5, M + lw + 2, y + 11],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(link) },
    }))
    page.node.addAnnot(annotation)
    y -= 15
    for (const l of address) {
      draw(l, M, y, regular, 7.5, GREY)
      y -= 9.5
    }
  }

  // ── Footer on every page ──────────────────────────────────────────────────
  const pages = pdf.getPages()
  pages.forEach((p, i) => {
    page = p
    rule(M + 14)
    draw("A customer's design from the 3D builder at pauljeggelsdesigns.co.za. Shapes are standard templates: Paul sets the final curves by hand.", M, M + 3, regular, 7, GREY)
    right(`Page ${i + 1} of ${pages.length}`, M + 3, regular, 7, GREY)
  })

  pdf.setTitle(safe(`Board spec: ${sheet.title || 'custom board'}`))
  pdf.setAuthor('Paul Jeggels Designs')
  pdf.setSubject("A customer's board design from the 3D builder")
  pdf.setCreator('pauljeggelsdesigns.co.za 3D board builder')
  pdf.setProducer('pauljeggelsdesigns.co.za')
  pdf.setCreationDate(now)
  pdf.setModificationDate(now)

  const who = (lead.name ?? '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(now)
  return { bytes: await pdf.save(), name: `PJD-board-spec-${who || 'customer'}-${day}.pdf`, pages: pages.length }
}
