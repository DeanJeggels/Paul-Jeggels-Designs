// Tells the n8n workflow "PJD New Lead Notification" about a saved lead, so it can email Paul.
//
// The workflow only answers posts that carry the key from public.pjd_secrets
// (supabase/migrations/005_pjd_lead_webhook_key.sql). Before 1 Dec 2026 it answered anyone who knew its address, which is
// why it was switched off after the probing of 26 Nov 2026.
//
// By the time this runs the lead is already in the table, so nothing here may fail the visitor's request. Whatever goes
// wrong is logged and the status is handed back. A 401 means the key this copy of the function holds is out of date (it
// was changed in the table), so the key is read again and the post is tried once more.

/** Reads the key. fresh = true means "do not trust what you remembered". */
export type KeyReader = (fresh: boolean) => Promise<string | null>

/** The workflow's last HTTP status, or null if it could not be reached at all. */
export async function notifyWorkflow(
  url: string,
  lead: Record<string, unknown>,
  readKey: KeyReader,
  post: typeof fetch = fetch,
): Promise<number | null> {
  let status: number | null = null
  try {
    const body = JSON.stringify(lead)
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = await readKey(attempt > 0)
      const res = await post(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { 'x-pjd-key': key } : {}) },
        body,
      })
      status = res.status
      // Let the connection go: nothing in the answer is used.
      await res.body?.cancel().catch(() => {})
      if (res.ok) {
        // One line for every lead that got through, so "was Paul emailed about this one?" can be answered from the log.
        console.log(`Lead ${lead.id}: the email workflow took it (${res.status})`)
        return status
      }
      console.error(`Lead ${lead.id}: the email workflow answered ${res.status}`)
      if (res.status !== 401) return status
    }
  } catch (err) {
    console.error(`Lead ${lead.id}: the email workflow could not be reached`, err)
  }
  return status
}
