import React, { useMemo } from 'react';
import { MODELS } from './models.js';
import { boardFunctions, outlineHalf, profile } from './geometry.js';
import { finLayout, finBase } from './fins.js';
import { feetInches, inchFraction, litres } from './format.js';

// Two sets of colours: cream on the site's dark background, and ink on paper for the spec sheet.
const THEMES = {
  dark: { line: '#F5F0E1', fill: 'rgba(245,240,225,0.07)', stringer: 'rgba(198,123,92,0.75)', small: 'rgba(245,240,225,0.6)', base: 'rgba(245,240,225,0.25)', dim: '#22b8d6', font: 'Cabin, sans-serif' },
  print: { line: '#1C1917', fill: 'rgba(28,25,23,0.045)', stringer: 'rgba(150,90,60,0.9)', small: '#57534e', base: 'rgba(28,25,23,0.3)', dim: '#0e7490', font: 'Helvetica, Arial, sans-serif' },
};

// Closed plan-shape path from one half of the outline. project maps board
// inches (x along, y across) to drawing units.
function planPath(half, project) {
  const pts = half.map(([x, y]) => project(x, y));
  for (let i = half.length - 1; i >= 0; i--) pts.push(project(half[i][0], -half[i][1]));
  return `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
}

/**
 * The spec drawing: plan shape and side profile with the measurements a
 * shaper reads off a board. Also what shows when a device cannot run the 3D view.
 */
export default function Blueprint({ state, measures, className = '', theme = 'dark' }) {
  const c = THEMES[theme];
  const { model, tail, fins: finSetup, length, width, thickness } = state;
  const drawing = useMemo(() => {
    const spec = { model, tail, fins: finSetup, length, width, thickness };
    const f = boardFunctions(spec);
    return { f, half: outlineHalf(spec, 140), prof: profile(spec, 120), fins: finLayout(spec, f) };
  }, [model, tail, finSetup, length, width, thickness]);

  const { f, half, prof, fins } = drawing;
  const { L, W } = f;
  const u = L / 60; // one text unit, so labels scale with the board
  const pad = 5 * u;
  const planMid = pad + W / 2 + 3 * u;
  const sideBase = planMid + W / 2 + 13 * u + f.noseRocker;
  const boxH = sideBase + 6 * u;
  const boxW = L + 2 * pad;
  const X = (x) => pad + x;
  const wide = f.tpl.wpXi * L;

  const deck = prof.map((r) => `${X(r.x).toFixed(2)} ${(sideBase - r.deck).toFixed(2)}`);
  const bottom = prof.slice().reverse().map((r) => `${X(r.x).toFixed(2)} ${(sideBase - r.bottom).toFixed(2)}`);

  const text = { fill: c.line, fontSize: 1.55 * u, fontFamily: c.font, fontWeight: 600 };
  const small = { ...text, fontSize: 1.2 * u, fill: c.small, fontWeight: 500, letterSpacing: 0.12 * u };
  const dim = { stroke: c.dim, strokeWidth: 0.09 * u, fill: 'none' };
  const tick = (x, y0, y1) => <line x1={X(x)} y1={y0} x2={X(x)} y2={y1} {...dim} strokeDasharray={`${0.5 * u} ${0.4 * u}`} />;

  return (
    <svg viewBox={`0 0 ${boxW} ${boxH}`} className={className} role="img" aria-label={`Plan and side view of a ${feetInches(L)} ${MODELS[model].name.toLowerCase()}`}>
      {/* Plan */}
      <path d={planPath(half, (x, y) => [X(x), planMid - y])} fill={c.fill} stroke={c.line} strokeWidth={0.13 * u} strokeLinejoin="round" />
      <line x1={X(f.edgeX(0))} y1={planMid} x2={X(L)} y2={planMid} stroke={c.stringer} strokeWidth={0.1 * u} />
      {fins.map((fin, i) => {
        const b = finBase(fin);
        const ang = (Math.atan2(fin.side * Math.sin(fin.toe), Math.cos(fin.toe)) * 180) / Math.PI;
        return (
          <rect
            key={i}
            x={X(fin.x)} y={planMid - fin.y - 0.14 * u} width={b} height={0.28 * u} rx={0.1 * u}
            fill={fin.ghost ? 'none' : c.line} stroke={c.line} strokeWidth={0.06 * u} opacity={0.75}
            transform={`rotate(${ang} ${X(fin.x)} ${planMid - fin.y})`}
          />
        );
      })}

      {/* Widths: 12" from the tail, the wide point, 12" from the nose */}
      {tick(12, planMid - f.halfWidth(12), planMid + f.halfWidth(12))}
      {tick(wide, planMid - W / 2, planMid + W / 2)}
      {tick(L - 12, planMid - f.halfWidth(L - 12), planMid + f.halfWidth(L - 12))}
      <text x={X(12)} y={planMid - W / 2 - 2.6 * u} textAnchor="middle" {...small}>TAIL</text>
      <text x={X(12)} y={planMid - W / 2 - 0.8 * u} textAnchor="middle" {...text}>{inchFraction(measures.tailWidth, 8)}</text>
      <text x={X(wide)} y={planMid - W / 2 - 2.6 * u} textAnchor="middle" {...small}>WIDTH</text>
      <text x={X(wide)} y={planMid - W / 2 - 0.8 * u} textAnchor="middle" {...text}>{inchFraction(W)}</text>
      <text x={X(L - 12)} y={planMid - W / 2 - 2.6 * u} textAnchor="middle" {...small}>NOSE</text>
      <text x={X(L - 12)} y={planMid - W / 2 - 0.8 * u} textAnchor="middle" {...text}>{inchFraction(measures.noseWidth, 8)}</text>

      {/* Length */}
      <line x1={X(0)} y1={planMid + W / 2 + 2.2 * u} x2={X(L)} y2={planMid + W / 2 + 2.2 * u} {...dim} />
      <line x1={X(0)} y1={planMid + W / 2 + 1.5 * u} x2={X(0)} y2={planMid + W / 2 + 2.9 * u} {...dim} />
      <line x1={X(L)} y1={planMid + W / 2 + 1.5 * u} x2={X(L)} y2={planMid + W / 2 + 2.9 * u} {...dim} />
      <text x={X(L / 2)} y={planMid + W / 2 + 4.6 * u} textAnchor="middle" {...text}>
        {feetInches(L)} <tspan {...small} dx={u}>{litres(measures.volume)} L</tspan>
      </text>

      {/* Side profile */}
      <line x1={X(0)} y1={sideBase} x2={X(L)} y2={sideBase} stroke={c.base} strokeWidth={0.06 * u} strokeDasharray={`${0.6 * u} ${0.5 * u}`} />
      <path d={`M${deck.join('L')}L${bottom.join('L')}Z`} fill={c.fill} stroke={c.line} strokeWidth={0.13 * u} strokeLinejoin="round" />
      <text x={X(0)} y={sideBase + 3.2 * u} {...small}>TAIL ROCKER {measures.tailRocker.toFixed(1)}&quot;</text>
      <text x={X(L / 2)} y={sideBase + 3.2 * u} textAnchor="middle" {...small}>THICKNESS {inchFraction(thickness)}</text>
      <text x={X(L)} y={sideBase + 3.2 * u} textAnchor="end" {...small}>NOSE ROCKER {measures.noseRocker.toFixed(1)}&quot;</text>
    </svg>
  );
}

/** Just the plan shape, nose up. For the shape and tail pickers. */
export function OutlineThumb({ model, tail, crop = 0, className = '', style, strokeWidth = 1.6 }) {
  const m = MODELS[model];
  const d = useMemo(() => {
    const spec = { model, tail: tail || m.defaultTail, ...m.ref };
    const half = outlineHalf(spec, crop ? 220 : 90);
    const L = m.ref.length;
    const kept = crop ? half.filter(([x]) => x <= crop) : half;
    const pts = kept.map(([x, y]) => `${y.toFixed(2)} ${(L - x).toFixed(2)}`);
    const back = kept.slice().reverse().map(([x, y]) => `${(-y).toFixed(2)} ${(L - x).toFixed(2)}`);
    return crop ? `M${back.join('L')}L${pts.join('L')}` : `M${pts.join('L')}L${back.join('L')}Z`;
  }, [model, tail, crop, m]);
  const L = m.ref.length;
  const hw = m.ref.width / 2 + 0.6;
  const box = crop ? `${-hw} ${L - crop} ${2 * hw} ${crop + 0.6}` : `${-hw} -0.6 ${2 * hw} ${L + 1.2}`;
  return (
    <svg viewBox={box} className={className} style={style} aria-hidden="true" preserveAspectRatio="xMidYMax meet">
      <path d={d} fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
