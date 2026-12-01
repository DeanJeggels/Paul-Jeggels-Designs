// The lead endpoint for every form on pauljeggelsdesigns.co.za. The work is in handler.ts, which takes what it needs
// from outside so that tests can run it against stand-ins. This file hands it the real things.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createHandler } from './handler.ts'

Deno.serve(createHandler({
  db: createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!),
  webhookUrl: 'https://n8n-uq4a.onrender.com/webhook/pjd-new-lead',
  logoUrl: 'https://pauljeggelsdesigns.co.za/images/pjd_logo.jpg',
}))
