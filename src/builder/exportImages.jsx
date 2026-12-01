// Pictures of the board for the spec sheet PDF: each side laid flat, and the spec drawing. All are JPEG data URLs on
// white, made in the browser from what the customer is looking at. (The two 3D pictures come from scene.js.)
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Blueprint from './Blueprint.jsx';
import { paintBoard } from './artwork.js';
import { TEX_PAD, outlineHalf } from './geometry.js';

const WIDTH = 1400; // pixels along the board
const EDGE = 14; // white margin round it

/**
 * The deck and the bottom as flat plan views, to scale, tail on the left. These are the same painting that is wrapped
 * round the 3D board, cut to the outline, so every colour, the logo and the customer's own artwork sit where they
 * will on the board.
 */
export function flatViews(state, measures, logo, art) {
  const paint = document.createElement('canvas');
  paint.width = 2048;
  paint.height = 1024;
  paintBoard(paint, { spec: state, design: state, volume: measures.volume, logo, art, quality: 0.5 });

  const L = state.length;
  const half = state.width / 2;
  const span = half * TEX_PAD; // the painting runs a little past the rail on each side
  const scale = (WIDTH - 2 * EDGE) / L;
  const outline = outlineHalf(state, 160);
  const views = {};
  ['deck', 'bottom'].forEach((side, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = Math.round(2 * half * scale + 2 * EDGE);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const trace = () => {
      ctx.beginPath();
      outline.forEach(([x, y], n) => (n ? ctx.lineTo(x * scale, -y * scale) : ctx.moveTo(x * scale, -y * scale)));
      for (let n = outline.length - 1; n >= 0; n--) ctx.lineTo(outline[n][0] * scale, outline[n][1] * scale);
      ctx.closePath();
    };
    ctx.translate(EDGE, canvas.height / 2);
    ctx.save();
    trace();
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(paint, 0, i * (paint.height / 2), paint.width, paint.height / 2, 0, -span * scale, L * scale, 2 * span * scale);
    ctx.restore();
    trace();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(28, 25, 23, 0.55)';
    ctx.stroke();
    views[side] = canvas.toDataURL('image/jpeg', 0.88);
  });
  return views;
}

/** The spec drawing (plan shape and side profile with its measurements), in ink on white. */
export async function drawingImage(state, measures) {
  // Render the same component the page shows, off screen, and take its SVG.
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(<Blueprint state={state} measures={measures} theme="print" />));
  const svg = host.querySelector('svg');
  const [, , boxW, boxH] = svg.getAttribute('viewBox').split(' ').map(Number);
  const width = 1600;
  const height = Math.round((width * boxH) / boxW);
  // An SVG drawn as an image needs a size of its own, or some browsers will not draw it.
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  const xml = new XMLSerializer().serializeToString(svg);
  root.unmount();

  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.9);
}
