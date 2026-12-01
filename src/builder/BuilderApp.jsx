import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Viewer from './Viewer.jsx';
import { ShapePanel, SizePanel, TailPanel, DesignPanel } from './panels.jsx';
import SendPanel from './SendPanel.jsx';
import { boardFor, measuresOf } from './geometry.js';
import { defaultState } from './design.js';
import { fromQuery, toQuery } from './share.js';
import { feetInches, inchFraction, litres } from './format.js';

// The five steps, and the angle the board turns to for each one.
const STEPS = [
  { id: 'shape', name: 'Shape', view: 'free' },
  { id: 'size', name: 'Size', view: 'free' },
  { id: 'tail', name: 'Tail & fins', view: 'fins' },
  { id: 'design', name: 'Colour', view: 'deck' },
  { id: 'send', name: 'Send', view: 'free' },
];

const Spec = ({ label, children, accent }) => (
  <div className="min-w-0">
    <p data-spec={label.toLowerCase()} className={`font-display leading-none tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-[1.75rem] ${accent ? 'text-pjd-teal' : 'text-white'}`}>{children}</p>
    <p className="mt-1.5 text-white/60 text-[10px] font-bold tracking-[0.2em] uppercase font-body">{label}</p>
  </div>
);

export default function BuilderApp() {
  const [state, setState] = useState(() => fromQuery(window.location.search) || defaultState());
  const [step, setStep] = useState(0);
  const [view, setView] = useState({ name: 'free' });
  const [side, setSideOnly] = useState('deck');
  const [art, setArt] = useState(null);
  const changed = useRef(false);
  const panel = useRef(null);
  const viewer = useRef(null);

  const update = useCallback((next) => {
    changed.current = true;
    setState(next);
  }, []);
  const set = useCallback((patch) => {
    changed.current = true;
    setState((s) => ({ ...s, ...patch }));
  }, []);

  // The shape only needs rebuilding when one of these five changes.
  const { model, tail, length, width, thickness } = state;
  const measures = useMemo(() => measuresOf(boardFor({ model, tail, length, width, thickness })), [model, tail, length, width, thickness]);

  // Keep the address bar pointing at this exact board, so it can be copied,
  // shared or come back to. Left alone until the visitor changes something.
  useEffect(() => {
    if (!changed.current) return undefined;
    const t = setTimeout(() => {
      try {
        window.history.replaceState(window.history.state, '', `${window.location.pathname}?${toQuery(state)}`);
      } catch {
        // Safari refuses more than 100 of these in 30 seconds. The next change tries again.
      }
    }, 500);
    return () => clearTimeout(t);
  }, [state]);

  const go = (i) => {
    setStep(i);
    setView({ name: STEPS[i].id === 'design' ? side : STEPS[i].view });
    // On a phone the steps sit below the board: bring the top of the new step into view.
    if (panel.current && window.matchMedia('(max-width: 1023px)').matches) {
      const form = STEPS[i].id === 'send';
      // What stays pinned above the step: the nav bar, and the board except on the form.
      const pinned = form ? 72 : 72 + Math.max(260, window.innerHeight * 0.4);
      const top = panel.current.getBoundingClientRect().top + window.scrollY - pinned;
      if (form || window.scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
    }
  };
  const setSide = (s) => {
    setSideOnly(s);
    setView({ name: s });
  };

  const current = STEPS[step];
  // On a phone the board stays pinned in view while it is being changed. On
  // the last step it lets go, so the form and the keyboard get the screen.
  const pin = current.id !== 'send';

  return (
    <div data-builder-pin={pin ? 'board' : 'steps'} className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(400px,30vw)] lg:h-[calc(100vh-11rem)] lg:min-h-[540px] lg:max-h-[980px] border-y border-white/10">
      {/* The board */}
      <div className={`${pin ? 'sticky top-[72px] z-20' : ''} h-[40svh] min-h-[260px] lg:static lg:h-auto lg:min-h-0 flex flex-col bg-pjd-dark`}>
        <div className="relative flex-1 min-h-0">
          <Viewer ref={viewer} state={state} measures={measures} art={art} view={view} onView={(name) => setView({ name })} />
        </div>
        <div className="shrink-0 grid grid-cols-4 gap-3 px-4 sm:px-6 py-3 sm:py-4 border-t border-white/10 bg-pjd-dark">
          <Spec label="Length">{feetInches(state.length)}</Spec>
          <Spec label="Width">{inchFraction(state.width)}</Spec>
          <Spec label="Thick">{inchFraction(state.thickness)}</Spec>
          <Spec label="Litres" accent>{litres(measures.volume)}</Spec>
        </div>
      </div>

      {/* The steps */}
      <div ref={panel} className="flex flex-col lg:min-h-0 lg:border-l border-white/10 bg-pjd-dark">
        <nav className={`sticky ${pin ? 'top-[calc(72px+max(40svh,260px))]' : 'top-[72px]'} z-10 lg:static shrink-0 flex overflow-x-auto scrollbar-hide border-b border-white/10 bg-pjd-dark`} aria-label="Builder steps">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-current={i === step ? 'step' : undefined}
              onClick={() => go(i)}
              className={`shrink-0 flex-1 px-3 sm:px-4 pt-3.5 pb-3 text-left border-b-2 transition-colors duration-200 cursor-pointer ${i === step ? 'border-pjd-teal' : 'border-transparent hover:bg-white/[0.03]'}`}
            >
              <span className={`block font-display text-sm leading-none ${i === step ? 'text-pjd-teal' : 'text-white/60'}`}>0{i + 1}</span>
              <span className={`block mt-1.5 text-[11px] font-bold tracking-[0.12em] uppercase whitespace-nowrap font-body ${i === step ? 'text-white' : 'text-white/60'}`}>{s.name}</span>
            </button>
          ))}
        </nav>

        <div className="flex-1 lg:min-h-0 lg:overflow-y-auto p-5 lg:p-7">
          <h2 className="sr-only">{current.name}</h2>
          {current.id === 'shape' && <ShapePanel state={state} setState={update} />}
          {current.id === 'size' && <SizePanel state={state} set={set} measures={measures} />}
          {current.id === 'tail' && <TailPanel state={state} set={set} />}
          {current.id === 'design' && <DesignPanel state={state} set={set} side={side} setSide={setSide} art={art} setArt={setArt} />}
          {current.id === 'send' && <SendPanel state={state} measures={measures} art={art} getSpecImages={() => viewer.current?.specImages()} />}
        </div>

        {current.id !== 'send' && (
          <div className="shrink-0 flex gap-3 p-5 lg:px-7 border-t border-white/10 bg-pjd-dark">
            {step > 0 && (
              <button type="button" onClick={() => go(step - 1)} aria-label={`Back to ${STEPS[step - 1].name}`} className="grid place-items-center w-14 border border-white/20 text-white/70 hover:text-white hover:border-white/50 transition-colors cursor-pointer">
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <button type="button" onClick={() => go(step + 1)} className="group flex-1 flex items-center justify-center gap-3 bg-pjd-teal text-pjd-dark font-bold py-4 text-sm tracking-widest uppercase hover:bg-pjd-cream transition-colors cursor-pointer font-body">
              {step === STEPS.length - 2 ? 'Send it to Paul' : `Next: ${STEPS[step + 1].name}`}
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
