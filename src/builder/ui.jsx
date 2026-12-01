import React, { useId } from 'react';
import { Minus, Plus, Check } from 'lucide-react';
import { PALETTE, swatchFill } from './design.js';

export const Heading = ({ children, hint }) => (
  <div className="mb-3 flex items-baseline justify-between gap-4">
    <h3 className="text-white/60 text-[11px] font-bold tracking-[0.2em] uppercase font-body">
      {children}
    </h3>
    {hint && <span className="text-white/60 text-xs font-body">{hint}</span>}
  </div>
);

/** A choice the customer taps: shape, tail, fin set-up, layout. */
export const Tile = ({ active, onClick, children, className = '', label }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    aria-label={label}
    className={`relative text-left border transition-colors duration-200 cursor-pointer ${
      active ? 'border-pjd-teal bg-pjd-teal/10 text-white' : 'border-white/12 bg-white/[0.03] text-white/75 hover:border-white/35 hover:text-white'
    } ${className}`}
  >
    {children}
  </button>
);

/** A small row of either-or choices. */
export const Segmented = ({ options, value, onChange, label }) => (
  <div role="group" aria-label={label} className="inline-flex flex-wrap border border-white/12">
    {options.map(([id, name]) => (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={value === id}
        className={`px-3.5 py-2 text-xs font-bold tracking-wider uppercase font-body transition-colors duration-200 cursor-pointer ${
          value === id ? 'bg-pjd-teal text-pjd-dark' : 'text-white/65 hover:text-white hover:bg-white/5'
        }`}
      >
        {name}
      </button>
    ))}
  </div>
);

/** A slider with nudge buttons either side and the value written the way surfers write it. */
export const Range = ({ label, value, min, max, step, onChange, format, note }) => {
  const id = useId();
  const clamp = (v) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="flex items-end justify-between mb-2">
        <label htmlFor={id} className="text-white/60 text-[11px] font-bold tracking-[0.2em] uppercase font-body">{label}</label>
        <output htmlFor={id} className="text-white text-2xl leading-none font-display tabular-nums">{format(value)}</output>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`Less ${label.toLowerCase()}`} className="shrink-0 w-9 h-9 grid place-items-center border border-white/15 text-white/70 hover:text-white hover:border-white/40 disabled:opacity-30 transition-colors cursor-pointer">
          <Minus className="w-3.5 h-3.5" />
        </button>
        <input
          id={id}
          type="range"
          className="pjd-range flex-1"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
          aria-valuetext={format(value)}
          style={{ '--fill': `${pct}%` }}
        />
        <button type="button" onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`} className="shrink-0 w-9 h-9 grid place-items-center border border-white/15 text-white/70 hover:text-white hover:border-white/40 disabled:opacity-30 transition-colors cursor-pointer">
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      {note && <p className="text-white/60 text-xs mt-2 font-body">{note}</p>}
    </div>
  );
};

/** Resin colours. Pass colors to offer a shorter list than the full palette. */
export const Swatches = ({ value, onChange, label, colors = PALETTE, custom = true }) => {
  const known = colors.some(([hex]) => hex === value);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {colors.map(([hex, name]) => (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          aria-pressed={value === hex}
          aria-label={name}
          title={name}
          className={`relative w-8 h-8 rounded-full cursor-pointer transition-transform duration-150 hover:scale-110 ${
            value === hex ? 'ring-2 ring-pjd-teal ring-offset-2 ring-offset-pjd-dark' : 'ring-1 ring-white/20'
          }`}
          style={{ background: swatchFill(hex) }}
        >
          {hex === 'clear' && <span className="absolute inset-0 m-auto w-px h-5 bg-pjd-stone/50 rotate-45" aria-hidden="true" />}
          {value === hex && hex !== 'clear' && <Check className="absolute inset-0 m-auto w-3.5 h-3.5 mix-blend-difference text-white" aria-hidden="true" />}
        </button>
      ))}
      {custom && (
        <label
          className={`relative w-8 h-8 rounded-full cursor-pointer overflow-hidden ${!known ? 'ring-2 ring-pjd-teal ring-offset-2 ring-offset-pjd-dark' : 'ring-1 ring-white/20'}`}
          style={{ background: !known ? value : 'conic-gradient(#e2572b, #f2c14e, #9fc59a, #1f8a9c, #6d4aa8, #f2a7b5, #e2572b)' }}
          title="Your own colour"
        >
          <span className="sr-only">Pick your own colour</span>
          <input type="color" value={known || value === 'clear' ? '#1f8a9c' : value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
      )}
    </div>
  );
};

export const Toggle = ({ checked, onChange, children }) => (
  <label className="flex items-center gap-3 cursor-pointer select-none">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
    <span className="w-10 h-6 rounded-full bg-white/15 peer-checked:bg-pjd-teal transition-colors duration-200 relative after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform after:duration-200 peer-checked:after:translate-x-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pjd-teal" />
    <span className="text-white/80 text-sm font-body">{children}</span>
  </label>
);
