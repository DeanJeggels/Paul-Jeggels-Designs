// Run with: deno test supabase/functions/submit-lead/
import { assertEquals } from 'jsr:@std/assert@1'
import { notifyWorkflow } from './notify.ts'

type Call = { url: string; key: string | null; body: unknown }

// A stand-in for fetch that answers with the given statuses in turn and records what it was sent.
function fakePost(statuses: Array<number | Error>) {
  const calls: Call[] = []
  const post = ((url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({ url: String(url), key: headers.get('x-pjd-key'), body: JSON.parse(String(init?.body)) })
    const next = statuses[calls.length - 1]
    if (next instanceof Error) return Promise.reject(next)
    return Promise.resolve(new Response('{}', { status: next }))
  }) as typeof fetch
  return { post, calls }
}

const URL_ = 'https://example.test/webhook/lead'
const lead = { id: 'abc', name: 'Sam' }

Deno.test('the lead is posted once, with the key', async () => {
  const { post, calls } = fakePost([200])
  const status = await notifyWorkflow(URL_, lead, () => Promise.resolve('k1'), post)
  assertEquals(status, 200)
  assertEquals(calls, [{ url: URL_, key: 'k1', body: lead }])
})

Deno.test('a refused key is read again and the post tried once more', async () => {
  const { post, calls } = fakePost([401, 200])
  const asked: boolean[] = []
  const status = await notifyWorkflow(URL_, lead, (fresh) => { asked.push(fresh); return Promise.resolve(fresh ? 'new' : 'old') }, post)
  assertEquals(status, 200)
  assertEquals(asked, [false, true])
  assertEquals(calls.map((c) => c.key), ['old', 'new'])
})

Deno.test('a key that stays refused is tried twice, no more', async () => {
  const { post, calls } = fakePost([401, 401, 200])
  assertEquals(await notifyWorkflow(URL_, lead, () => Promise.resolve('k'), post), 401)
  assertEquals(calls.length, 2)
})

Deno.test('other failures are not retried: the workflow may already have sent the email', async () => {
  for (const code of [404, 500, 502]) {
    const { post, calls } = fakePost([code, 200])
    assertEquals(await notifyWorkflow(URL_, lead, () => Promise.resolve('k'), post), code)
    assertEquals(calls.length, 1)
  }
})

Deno.test('with no key the post still goes, without the header', async () => {
  const { post, calls } = fakePost([401, 401])
  assertEquals(await notifyWorkflow(URL_, lead, () => Promise.resolve(null), post), 401)
  assertEquals(calls[0].key, null)
})

Deno.test('nothing here can throw: not a dead network, not a key that cannot be read', async () => {
  const dead = fakePost([new TypeError('network down')])
  assertEquals(await notifyWorkflow(URL_, lead, () => Promise.resolve('k'), dead.post), null)
  const noKey = fakePost([200])
  assertEquals(await notifyWorkflow(URL_, lead, () => Promise.reject(new Error('db down')), noKey.post), null)
  assertEquals(noKey.calls.length, 0)
})
