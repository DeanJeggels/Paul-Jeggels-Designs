import React, { useRef } from 'react';
import { Shuffle, Upload, X } from 'lucide-react';
import { MODELS, MODEL_ORDER, TAILS, FIN_SETUPS, FIN_SYSTEMS, GLASS_JOBS, STEPS } from './models.js';
import { LAYOUTS, LOOKS, LOGO_SPOTS, INKS, FIN_COLORS, FOAM, swatchFill, withModel } from './design.js';
import { cleanName } from './share.js';
import { OutlineThumb } from './Blueprint.jsx';
import { Heading, Tile, Segmented, Range, Swatches, Toggle } from './ui.jsx';
import { feetInches, inchFraction, litres, toCm } from './format.js';

const note = 'text-white/60 text-sm leading-relaxed font-body';
const field = 'w-full bg-white/5 border border-white/15 text-white placeholder-white/35 px-4 py-3 text-sm font-body focus:outline-none focus:border-pjd-teal transition-colors';

// ─── 01 SHAPE ────────────────────────────────────────────────────────────────

export const ShapePanel = ({ state, setState }) => (
  <div>
    <p className={`${note} mb-5`}>Start with the kind of board. Everything after this can be changed.</p>
    <div className="grid grid-cols-1 gap-2.5">
      {MODEL_ORDER.map((id) => {
        const m = MODELS[id];
        return (
          <Tile key={id} active={state.model === id} onClick={() => state.model !== id && setState(withModel(state, id))} className="px-4 py-3 flex gap-4 items-center">
            {/* Drawn to scale against each other: the longboard is the tall one. */}
            <div className="w-7 h-[76px] shrink-0 flex items-end justify-center">
              <OutlineThumb model={id} className="w-full text-pjd-cream" style={{ height: `${Math.round((m.ref.length / 110) * 100)}%` }} />
            </div>
            <div className="min-w-0">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-white text-xl leading-tight font-display">{m.name}</span>
                <span className="text-pjd-teal text-[10px] font-bold tracking-[0.18em] uppercase font-body">{m.tag}</span>
              </p>
              <p className="text-white/60 text-xs leading-snug font-body mt-1">{m.blurb}</p>
            </div>
          </Tile>
        );
      })}
    </div>
  </div>
);

// ─── 02 SIZE ─────────────────────────────────────────────────────────────────

const Stat = ({ label, value }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-white/8">
    <dt className="text-white/60 text-xs font-body">{label}</dt>
    <dd className="text-white text-sm font-body tabular-nums">{value}</dd>
  </div>
);

export const SizePanel = ({ state, set, measures }) => {
  const m = MODELS[state.model];
  const r = m.range;
  const wide = measures.widePoint;
  const standard = state.length === m.ref.length && state.width === m.ref.width && state.thickness === m.ref.thickness;
  return (
    <div className="flex flex-col gap-7">
      <p className={note}>
        Not sure of your numbers? Leave these where they are and give Paul your height and weight on the last step. He sizes every board himself.
      </p>
      <Range label="Length" value={state.length} min={r.length[0]} max={r.length[1]} step={STEPS.length} onChange={(length) => set({ length })} format={feetInches} note={`${toCm(state.length).toFixed(0)} cm`} />
      <Range label="Width" value={state.width} min={r.width[0]} max={r.width[1]} step={STEPS.width} onChange={(width) => set({ width })} format={inchFraction} note={`${toCm(state.width).toFixed(1)} cm at the widest point`} />
      <Range label="Thickness" value={state.thickness} min={r.thickness[0]} max={r.thickness[1]} step={STEPS.thickness} onChange={(thickness) => set({ thickness })} format={inchFraction} note={`${toCm(state.thickness).toFixed(1)} cm at the thickest point`} />

      <div>
        <Heading hint={!standard && (
          <button type="button" onClick={() => set({ ...m.ref })} className="underline hover:text-white transition-colors cursor-pointer">Back to the standard size</button>
        )}>What that gives you</Heading>
        <dl>
          <Stat label="Volume" value={`${litres(measures.volume)} litres`} />
          <Stat label={'Nose width, 12" back from the tip'} value={inchFraction(measures.noseWidth, 8)} />
          <Stat label={'Tail width, 12" up from the tail'} value={inchFraction(measures.tailWidth, 8)} />
          <Stat label="Wide point" value={Math.abs(wide) < 0.2 ? 'At centre' : `${inchFraction(Math.abs(wide), 4)} ${wide > 0 ? 'ahead of' : 'behind'} centre`} />
          <Stat label="Rocker, nose and tail" value={`${measures.noseRocker.toFixed(1)}" and ${measures.tailRocker.toFixed(1)}"`} />
        </dl>
        <p className="text-white/60 text-xs leading-relaxed mt-3 font-body">
          Volume is measured from the 3D shape, so it moves as you move the sliders. Paul sets the final rocker, rails and foil by hand.
        </p>
      </div>
    </div>
  );
};

// ─── 03 TAIL AND FINS ────────────────────────────────────────────────────────

export const TailPanel = ({ state, set }) => {
  const m = MODELS[state.model];
  return (
    <div className="flex flex-col gap-8">
      <div>
        <Heading>Tail</Heading>
        <div className="grid grid-cols-3 gap-2.5">
          {m.tails.map((id) => (
            <Tile key={id} active={state.tail === id} onClick={() => set({ tail: id })} className="pt-3 pb-2.5 px-2 flex flex-col items-center gap-2">
              <OutlineThumb model={state.model} tail={id} crop={13} className="w-full h-16 text-pjd-cream" />
              <span className="text-xs font-bold tracking-wider uppercase font-body">{TAILS[id].name}</span>
            </Tile>
          ))}
        </div>
        <p className={`${note} mt-3`}>{TAILS[state.tail].blurb}</p>
      </div>

      <div>
        <Heading>Fins</Heading>
        <div className="grid grid-cols-2 gap-2.5">
          {m.fins.map((id) => (
            <Tile key={id} active={state.fins === id} onClick={() => set({ fins: id })} className="p-3.5">
              <p className="text-white text-lg leading-tight font-display">{FIN_SETUPS[id].name}</p>
              <p className="text-white/60 text-xs mt-1 font-body">{id === 'twin' && m.keels ? '2 keel fins. Fast and free.' : FIN_SETUPS[id].blurb}</p>
            </Tile>
          ))}
        </div>
      </div>

      <div>
        <Heading>Fin system</Heading>
        <Segmented label="Fin system" options={FIN_SYSTEMS.map((f) => [f.id, f.name])} value={state.finSystem} onChange={(finSystem) => set({ finSystem })} />
      </div>

      <div>
        <Heading>Fin colour</Heading>
        <Swatches label="Fin colour" colors={FIN_COLORS} value={state.finColor} onChange={(finColor) => set({ finColor })} />
      </div>
    </div>
  );
};

// ─── 04 COLOUR ───────────────────────────────────────────────────────────────

// A capsule that hints at each layout, in the colours picked so far.
function layoutPreview(id, colors) {
  const [a, b, c] = colors.map(swatchFill);
  switch (id) {
    case 'tint': return { background: a };
    case 'rails': return { background: b, boxShadow: `inset 0 0 0 4px ${a}` };
    case 'bands': return { background: FOAM, boxShadow: `inset 0 0 0 2px ${FOAM}, inset 0 0 0 5px ${a}, inset 0 0 0 8px ${b}` };
    case 'fade': return { background: `linear-gradient(90deg, ${a}, ${b})` };
    case 'dip': return { background: `linear-gradient(105deg, ${FOAM} 58%, ${b} 58% 64%, ${a} 64%)` };
    case 'stripes': return { background: `linear-gradient(0deg, ${FOAM} 14%, ${b} 14% 22%, ${FOAM} 22% 32%, ${a} 32% 68%, ${FOAM} 68% 78%, ${b} 78% 86%, ${FOAM} 86%)` };
    case 'swirl': return { background: `radial-gradient(60% 120% at 20% 30%, ${a} 0 40%, transparent 41%), radial-gradient(70% 120% at 75% 70%, ${c} 0 38%, transparent 39%), ${b}` };
    default: return { background: FOAM };
  }
}

const LookEditor = ({ look, onChange }) => {
  const layout = LAYOUTS[look.layout];
  const setColor = (i, hex) => onChange({ ...look, colors: look.colors.map((c, k) => (k === i ? hex : c)) });
  // A layout that was just picked with nothing but clear in it would look like no change at all.
  const pick = (id) => {
    const needs = LAYOUTS[id].colors.length;
    const colors = look.colors.slice();
    if (needs && colors.slice(0, needs).every((c) => c === 'clear')) colors[0] = '#1f8a9c';
    if (id === 'swirl') {
      if (colors[1] === 'clear') colors[1] = '#f3ead7';
      if (colors[2] === 'clear') colors[2] = '#22366e';
    }
    if ((id === 'fade' || id === 'bands') && colors[1] === 'clear') colors[1] = '#f2c14e';
    onChange({ ...look, layout: id, colors });
  };
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Heading>Layout</Heading>
        <div className="grid grid-cols-4 gap-2">
          {Object.entries(LAYOUTS).map(([id, l]) => (
            <Tile key={id} active={look.layout === id} onClick={() => pick(id)} className="px-2 pt-3 pb-2 flex flex-col items-center gap-2">
              <span className="block w-full h-5 rounded-full ring-1 ring-black/20" style={layoutPreview(id, look.colors)} />
              <span className="text-[11px] font-bold tracking-wider uppercase font-body">{l.name}</span>
            </Tile>
          ))}
        </div>
      </div>

      {layout.colors.map((label, i) => (
        <div key={label}>
          <Heading>{label}</Heading>
          <Swatches label={label} value={look.colors[i]} onChange={(hex) => setColor(i, hex)} />
        </div>
      ))}

      {layout.amount && (
        <Range label={layout.amount} value={Math.round(look.amount * 100)} min={0} max={100} step={5} onChange={(v) => onChange({ ...look, amount: v / 100 })} format={(v) => `${v}%`} />
      )}
      {layout.end && (
        <div>
          <Heading>Dipped from</Heading>
          <Segmented label="Dipped from" options={[['nose', 'Nose'], ['tail', 'Tail']]} value={look.end} onChange={(end) => onChange({ ...look, end })} />
        </div>
      )}
      {layout.seed && (
        <button type="button" onClick={() => onChange({ ...look, seed: (look.seed % 999) + 1 })} className="self-start inline-flex items-center gap-2 border border-white/20 text-white/80 hover:text-white hover:border-white/50 px-4 py-2.5 text-xs font-bold tracking-wider uppercase font-body transition-colors cursor-pointer">
          <Shuffle className="w-3.5 h-3.5" /> Pour another swirl
        </button>
      )}
    </div>
  );
};

export const DesignPanel = ({ state, set, side, setSide, art, setArt }) => {
  const file = useRef(null);
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      // Some SVG files carry no size of their own and cannot be placed.
      if (!img.width || !img.height) {
        URL.revokeObjectURL(url);
        return;
      }
      // Keep big photos from slowing the board down: redraw them at a sensible size.
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      setArt({ image: c, name: f.name.slice(0, 60), side, x: 0.5, y: 0, size: 0.5, rot: 0, blend: true });
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    e.target.value = '';
  };
  const bottom = side === 'bottom';
  const look = bottom ? state.bottom : state.deck;
  const applyLook = (l) => set({ deck: l.deck, bottom: l.bottom, pinline: l.pinline, logo: { ...state.logo, ink: l.ink } });

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Heading>Start from a look</Heading>
        <div className="flex gap-2.5 overflow-x-auto scrollbar-hide -mx-5 px-5 lg:-mx-7 lg:px-7 pb-1">
          {LOOKS.map((l) => (
            <button key={l.id} type="button" onClick={() => applyLook(l)} className="shrink-0 w-24 group cursor-pointer text-left">
              <span className="block h-7 rounded-full ring-1 ring-white/15 group-hover:ring-white/50 transition-shadow" style={layoutPreview(l.deck.layout, l.deck.colors)} />
              <span className="block mt-2 text-white/70 group-hover:text-white text-xs font-body transition-colors">{l.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <Segmented label="Side of the board" options={[['deck', 'Deck'], ['bottom', 'Bottom']]} value={side} onChange={setSide} />
        {bottom && (
          <div className="mt-4">
            <Toggle checked={state.bottom.same} onChange={(same) => set({ bottom: { ...state.bottom, same } })}>Same as the deck</Toggle>
          </div>
        )}
      </div>

      {!(bottom && state.bottom.same) && (
        <LookEditor look={look} onChange={(next) => set(bottom ? { bottom: { ...state.bottom, ...next } } : { deck: next })} />
      )}

      <div className="flex flex-col gap-4">
        <Heading>Pinline</Heading>
        <Toggle checked={state.pinline.on} onChange={(on) => set({ pinline: { ...state.pinline, on } })}>A fine line that follows the rail</Toggle>
        {state.pinline.on && <Swatches label="Pinline colour" colors={INKS.concat([['#f2c14e', 'Butter'], ['#22366e', 'Navy']])} value={state.pinline.color} onChange={(color) => set({ pinline: { on: true, color } })} />}
      </div>

      <div className="flex flex-col gap-4">
        <Heading>Logo</Heading>
        <Segmented label="Logo on the deck" options={LOGO_SPOTS} value={state.logo.deck} onChange={(deck) => set({ logo: { ...state.logo, deck } })} />
        <Toggle checked={state.logo.bottom === 'large'} onChange={(on) => set({ logo: { ...state.logo, bottom: on ? 'large' : 'none' } })}>Large logo on the bottom</Toggle>
        <Swatches label="Logo colour" colors={INKS} custom={false} value={state.logo.ink} onChange={(ink) => set({ logo: { ...state.logo, ink } })} />
      </div>

      <div>
        <Heading>Name on the stringer</Heading>
        <input type="text" className={field} placeholder="Shaped for Dean" maxLength={28} value={state.name} onChange={(e) => set({ name: cleanName(e.target.value) })} aria-label="Name on the stringer" />
        <p className="text-white/60 text-xs mt-2 font-body">Paul pencils it along the stringer on the deck, with your dimensions on the bottom.</p>
      </div>

      <div>
        <Heading>Your own artwork</Heading>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
        {!art ? (
          <button type="button" onClick={() => file.current?.click()} className="w-full flex items-center justify-center gap-2 border border-dashed border-white/25 text-white/75 hover:text-white hover:border-white/50 py-4 text-xs font-bold tracking-wider uppercase font-body transition-colors cursor-pointer">
            <Upload className="w-4 h-4" /> Add a logo or picture
          </button>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3 border border-white/12 px-3.5 py-2.5">
              <span className="text-white/80 text-sm truncate font-body">{art.name}</span>
              <button type="button" onClick={() => setArt(null)} aria-label="Remove the artwork" className="text-white/60 hover:text-white transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <Segmented label="Artwork side" options={[['deck', 'On the deck'], ['bottom', 'On the bottom']]} value={art.side} onChange={(s) => { setArt({ ...art, side: s }); setSide(s); }} />
            <Range label="Along the board" value={Math.round(art.x * 100)} min={5} max={95} step={1} onChange={(v) => setArt({ ...art, x: v / 100 })} format={(v) => `${v}%`} />
            <Range label="Across the board" value={Math.round(art.y * 100)} min={-80} max={80} step={2} onChange={(v) => setArt({ ...art, y: v / 100 })} format={(v) => (v === 0 ? 'Centre' : `${Math.abs(v)}%`)} />
            <Range label="Size" value={Math.round(art.size * 100)} min={10} max={160} step={2} onChange={(v) => setArt({ ...art, size: v / 100 })} format={(v) => `${v}%`} />
            <Range label="Turn" value={art.rot} min={-180} max={180} step={5} onChange={(rot) => setArt({ ...art, rot })} format={(v) => `${v}°`} />
            <Toggle checked={art.blend} onChange={(blend) => setArt({ ...art, blend })}>Let white areas show the board through</Toggle>
          </div>
        )}
        <p className="text-white/60 text-xs mt-3 font-body">
          Paul sees your picture on the board in the spec sheet he gets, so he knows where you want it. He will ask you for the original file.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <Heading>Finish and glassing</Heading>
        <Segmented label="Finish" options={[['gloss', 'Gloss polish'], ['sanded', 'Sanded']]} value={state.finish} onChange={(finish) => set({ finish })} />
        <label className="block">
          <span className="sr-only">Glass job</span>
          <select className={`${field} bg-pjd-dark appearance-none cursor-pointer`} value={state.glass} onChange={(e) => set({ glass: e.target.value })}>
            {GLASS_JOBS.map((g) => <option key={g.id} value={g.id}>Glass job: {g.label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
};
