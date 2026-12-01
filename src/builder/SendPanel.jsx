import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle, Loader, AlertCircle, Link2, Check, FileDown } from 'lucide-react';
import PhoneField from '../components/PhoneField';
import PrivacyNote from '../components/PrivacyNote';
import { leadSource, adKeyword } from '../utils/cameFrom';
import { MODELS, TAILS, FIN_SETUPS } from './models.js';
import { describeLook } from './design.js';
import { leadFields, shareUrl } from './share.js';
import { buildSheet } from './specSheet.js';
import { dims, litres } from './format.js';
import { Heading } from './ui.jsx';

const SUBMIT_LEAD_URL = 'https://dplbfhwqbmnzmrncxain.supabase.co/functions/v1/submit-lead';

const input = 'w-full bg-white/5 border border-white/15 text-white placeholder-white/35 px-4 py-3 text-sm font-body focus:outline-none focus:border-pjd-teal transition-colors';
const select = 'w-full bg-pjd-dark border border-white/15 text-white px-4 py-3 text-sm font-body focus:outline-none focus:border-pjd-teal transition-colors appearance-none';
const label = 'block text-white/60 text-[11px] font-bold tracking-[0.2em] uppercase mb-2 font-body';

const Row = ({ name, children }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-white/8">
    <dt className="text-white/60 text-xs font-body shrink-0">{name}</dt>
    <dd className="text-white text-sm text-right font-body">{children}</dd>
  </div>
);

// The spec sheet comes back from the lead function as base64. Turn it into something the browser can save.
function pdfUrl(base64) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}

/** The last step: what was built, and the form that sends it to Paul. */
export default function SendPanel({ state, measures, art, getSpecImages }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', phoneValid: true, height: '', weight: '', level: '', waves: '', notes: '' });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(null); // the spec sheet PDF, once it has been made: { url, name }
  const field = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // Let go of the PDF when the panel goes away.
  useEffect(() => () => { if (sheet) URL.revokeObjectURL(sheet.url); }, [sheet]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(state, window.location.origin));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked: the address bar already holds the same link.
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.phoneValid) {
      setStatus('error');
      setError('That phone number does not look right. Correct it, or clear the field if you would rather not leave one.');
      return;
    }
    setStatus('loading');
    const notes = [form.level && `Surfing level: ${form.level}.`, form.notes.trim()].filter(Boolean).join(' ');
    // Pictures of the board for the spec sheet Paul gets. Without them the sheet still carries every number and colour.
    let images = {};
    try {
      images = (await getSpecImages?.()) || {};
    } catch {
      images = {};
    }
    const payload = {
      name: form.name,
      email: form.email,
      phone: form.phone || null,
      interest: 'custom',
      height_cm: form.height,
      weight_kg: form.weight,
      wave_type: form.waves || null,
      ...leadFields(state, measures, { notes, artName: art?.name }),
      source: leadSource('website_builder'),
      ad_keyword: adKeyword(),
      // Not stored with the enquiry: the lead function turns these into the PDF spec sheet it sends on to Paul.
      spec_sheet: buildSheet(state, measures, { height: form.height, weight: form.weight, level: form.level, waves: form.waves, notes: form.notes.trim() }, art),
      spec_images: images,
    };
    try {
      const res = await fetch(SUBMIT_LEAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Something went wrong.');
      if (typeof result.spec_pdf === 'string' && result.spec_pdf) {
        try {
          setSheet({ url: pdfUrl(result.spec_pdf), name: result.spec_pdf_name || 'PJD-board-spec.pdf' });
        } catch {
          // The enquiry went through. Only the customer's own copy of the sheet is missing.
        }
      }
      setStatus('success');
    } catch (err) {
      setStatus('error');
      setError(err.message || 'Something went wrong. Please try again, or call Paul on +27 82 960 9353.');
    }
  };

  if (status === 'success') {
    return (
      <div className="text-center py-10">
        <CheckCircle className="w-14 h-14 text-pjd-teal mx-auto mb-5" />
        <h3 className="text-3xl text-white mb-3 font-display">You're On Paul's Radar.</h3>
        <p className="text-white/60 leading-relaxed mb-8 font-body max-w-sm mx-auto">
          Paul has your {MODELS[state.model].name.toLowerCase()} and a spec sheet with every detail of it. He will come back to you within 24 hours with a quote.
        </p>
        <div className="flex flex-col items-center gap-3">
          {sheet && (
            <a href={sheet.url} download={sheet.name} className="inline-flex items-center gap-2 bg-pjd-teal text-pjd-dark hover:bg-pjd-cream px-6 py-3.5 text-xs font-bold tracking-widest uppercase font-body transition-colors cursor-pointer">
              <FileDown className="w-4 h-4" /> Download your spec sheet (PDF)
            </a>
          )}
          <button type="button" onClick={copy} className="inline-flex items-center gap-2 border border-white/20 text-white/80 hover:text-white hover:border-white/50 px-6 py-3.5 text-xs font-bold tracking-widest uppercase font-body transition-colors cursor-pointer">
            {copied ? <><Check className="w-4 h-4" /> Link copied</> : <><Link2 className="w-4 h-4" /> Copy a link to this board</>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Heading>Your board</Heading>
        <dl>
          <Row name="Shape">{MODELS[state.model].name}</Row>
          <Row name="Size">{dims(state)}</Row>
          <Row name="Volume">{litres(measures.volume)} litres</Row>
          <Row name="Tail and fins">{TAILS[state.tail].name}, {FIN_SETUPS[state.fins].name.toLowerCase()}</Row>
          <Row name="Deck">{describeLook(state.deck)}</Row>
          <Row name="Bottom">{state.bottom.same ? 'Same as the deck' : describeLook(state.bottom)}</Row>
        </dl>
        <button type="button" onClick={copy} className="mt-4 inline-flex items-center gap-2 text-white/70 hover:text-white text-xs font-bold tracking-widest uppercase font-body transition-colors cursor-pointer">
          {copied ? <><Check className="w-4 h-4 text-pjd-teal" /> Link copied</> : <><Link2 className="w-4 h-4" /> Copy a link to this board</>}
        </button>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-5">
        <Heading>Send it to Paul</Heading>
        <p className="text-white/60 text-sm leading-relaxed -mt-2 font-body">
          Paul gets this exact board as a spec sheet with every measurement and colour, checks the size against your height, weight and the waves you surf, and replies with a quote. Nothing is ordered until you have spoken to him.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={label} htmlFor="b-name">Name <span className="text-pjd-teal">*</span></label>
            <input id="b-name" type="text" className={input} placeholder="John Smith" value={form.name} onChange={field('name')} required autoComplete="name" />
          </div>
          <div>
            <label className={label} htmlFor="b-email">Email <span className="text-pjd-teal">*</span></label>
            <input id="b-email" type="email" className={input} placeholder="john@example.com" value={form.email} onChange={field('email')} required autoComplete="email" />
          </div>
          <PhoneField
            wrapperClassName="sm:col-span-2"
            label="Phone"
            labelClassName={label}
            className={input}
            selectClassName={select}
            onChange={(value, meta) => setForm((f) => ({ ...f, phone: value, phoneValid: meta.valid }))}
          />
          <div>
            <label className={label} htmlFor="b-height">Height in cm</label>
            <input id="b-height" type="text" inputMode="decimal" className={input} placeholder="180" value={form.height} onChange={field('height')} maxLength={10} />
          </div>
          <div>
            <label className={label} htmlFor="b-weight">Weight in kg</label>
            <input id="b-weight" type="text" inputMode="decimal" className={input} placeholder="75" value={form.weight} onChange={field('weight')} maxLength={10} />
          </div>
          <div>
            <label className={label} htmlFor="b-level">How long you have surfed</label>
            <select id="b-level" className={select} value={form.level} onChange={field('level')}>
              <option value="">Choose one</option>
              <option value="just starting out">Just starting out</option>
              <option value="a few years">A few years</option>
              <option value="most of my life">Most of my life</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="b-waves">Where you surf</label>
            <select id="b-waves" className={select} value={form.waves} onChange={field('waves')}>
              <option value="">Choose one</option>
              <option value="beach_break">Beach breaks</option>
              <option value="point_break">Point or reef breaks</option>
              <option value="all">A bit of everything</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="b-notes">Anything else</label>
            <textarea id="b-notes" className={`${input} resize-none h-24`} placeholder="Your local break, the board you ride now, what you want this one to do better." value={form.notes} onChange={field('notes')} maxLength={2000} />
          </div>
        </div>

        {status === 'error' && (
          <div className="flex items-start gap-3 p-4 bg-red-500/10 border border-red-500/30 text-red-300 text-sm font-body" role="alert">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <PrivacyNote />

        <button type="submit" disabled={status === 'loading'} className="w-full flex items-center justify-center gap-3 bg-pjd-teal text-pjd-dark font-bold py-5 text-sm tracking-widest uppercase hover:bg-pjd-cream transition-colors disabled:opacity-50 cursor-pointer font-body">
          {status === 'loading' ? <><Loader className="w-4 h-4 animate-spin" /> Sending to Paul</> : <>Send My Board to Paul <ArrowRight className="w-4 h-4" /></>}
        </button>
      </form>
    </div>
  );
}
