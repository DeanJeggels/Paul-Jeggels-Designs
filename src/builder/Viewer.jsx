import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Camera, Minus, Plus, Ruler, Rotate3d } from 'lucide-react';
import Blueprint from './Blueprint.jsx';
import { paintBoard } from './artwork.js';
import { boardFor, outlineHalf } from './geometry.js';
import { buildFins } from './fins.js';
import { drawingImage, flatViews } from './exportImages.jsx';
import { dims, litres } from './format.js';

const VIEWS = [
  ['free', '3D'],
  ['deck', 'Deck'],
  ['bottom', 'Bottom'],
  ['side', 'Side'],
  ['fins', 'Fins'],
];

const LOGO_SRC = '/images/pjd_logo_lam.webp';
const PENCIL_FONT = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600&display=swap';

const chip = 'h-9 px-3 text-[11px] font-bold tracking-[0.14em] uppercase font-body transition-colors duration-200 cursor-pointer';
const round = 'w-9 h-9 grid place-items-center bg-black/35 backdrop-blur-sm border border-white/10 text-white/75 hover:text-white hover:border-white/35 transition-colors duration-200 cursor-pointer';

/**
 * The board itself: the 3D view, with the spec drawing as the other view and
 * as the fallback where WebGL is not available.
 */
export default function Viewer({ ref, state, measures, art, view, onView }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const paper = useRef(null); // the canvases the artwork is painted on: { quick, sharp }
  const frame = useRef(0);
  const settle = useRef(0);
  const opening = useRef(true); // the scene opens on its own slow turn
  const [mode, setMode] = useState('loading'); // loading | 3d | flat
  const [drawing, setDrawing] = useState(false); // spec drawing switched on by hand
  const [logo, setLogo] = useState(null);
  const [fonts, setFonts] = useState(0);
  const [hint, setHint] = useState(true);

  // Start the 3D scene. three.js is its own chunk, fetched here and nowhere else.
  useEffect(() => {
    let gone = false;
    let observer;
    let visible;
    import('./scene.js')
      .then(({ BoardScene }) => {
        if (gone) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const s = new BoardScene(canvas.current, { reducedMotion: reduced, onContextLost: () => setMode('flat') });
        scene.current = s;
        if (import.meta.env.DEV) window.__pjdScene = s; // for poking at the scene from the console
        s.onFirstFrame = () => setMode('3d');
        const size = () => s.resize(wrap.current.clientWidth, wrap.current.clientHeight);
        size();
        observer = new ResizeObserver(size);
        observer.observe(wrap.current);
        // Only draw while the board is on screen.
        visible = new IntersectionObserver(([entry]) => (entry.isIntersecting ? s.start() : s.stop()));
        visible.observe(wrap.current);
        setMode((m) => (m === 'loading' ? 'ready' : m));
      })
      .catch(() => !gone && setMode('flat'));
    return () => {
      gone = true;
      observer?.disconnect();
      visible?.disconnect();
      cancelAnimationFrame(frame.current);
      clearTimeout(settle.current);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  // Logo and the pencil font for the writing on the stringer.
  useEffect(() => {
    const img = new Image();
    img.onload = () => setLogo(img);
    img.src = LOGO_SRC;
    if (!document.querySelector(`link[href="${PENCIL_FONT}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = PENCIL_FONT;
      document.head.appendChild(link);
    }
    const again = () => setFonts((n) => n + 1);
    Promise.allSettled([document.fonts.load('600 40px Caveat'), document.fonts.load('italic 700 40px Cabin')]).then(again);
    // The stylesheet arrives after this runs, so ask once more when it has.
    const late = setTimeout(() => document.fonts.load('600 40px Caveat').then(again, () => {}), 1500);
    return () => clearTimeout(late);
  }, []);

  const ready = mode === 'ready' || mode === '3d';

  // The meshes are built here, from plain numbers, and handed straight to the scene.
  const { model, tail, length, width, thickness, fins: finSetup } = state;
  const shape = useMemo(() => {
    const spec = { model, tail, length, width, thickness };
    const board = boardFor(spec);
    return { board, fins: buildFins({ model, fins: finSetup }, board.fns), outline: outlineHalf(spec, 90) };
  }, [model, tail, length, width, thickness, finSetup]);

  useEffect(() => {
    if (ready) scene.current?.setBoard(shape.board, shape.fins, shape.outline);
  }, [ready, shape]);

  // Repaint the artwork when the design changes. While a slider is moving the
  // board is painted on a light canvas, once a frame at most, so it keeps up
  // with the hand. A moment after the last change it is painted again on the
  // sharp one. Small screens only ever need the light one.
  useEffect(() => {
    if (!ready) return undefined;
    const paint = (canvas) => {
      const s = scene.current;
      if (!s) return;
      paintBoard(canvas, { spec: state, design: state, volume: measures.volume, logo, art, quality: canvas.width / 4096 });
      s.setArtwork(canvas);
    };
    cancelAnimationFrame(frame.current);
    clearTimeout(settle.current);
    frame.current = requestAnimationFrame(() => {
      const s = scene.current;
      if (!s) return;
      if (!paper.current) {
        const make = (w) => Object.assign(document.createElement('canvas'), { width: w, height: w / 2 });
        const big = window.matchMedia('(min-width: 900px)').matches && s.renderer.capabilities.maxTextureSize >= 4096;
        paper.current = { quick: make(2048), sharp: big ? make(4096) : null };
        // The very first paint goes straight to the sharp canvas: nothing is moving yet.
        paint(paper.current.sharp || paper.current.quick);
        return;
      }
      paint(paper.current.quick);
      if (paper.current.sharp) settle.current = setTimeout(() => paint(paper.current.sharp), 260);
    });
    return () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(settle.current);
    };
  }, [ready, state, measures.volume, logo, art, fonts]);

  useEffect(() => { if (ready) scene.current?.setFinish(state.finish); }, [ready, state.finish]);
  useEffect(() => { if (ready) scene.current?.setFinColor(state.finColor); }, [ready, state.finColor]);
  useEffect(() => {
    if (!ready) return;
    // The first run is the opening view, which the scene is already showing.
    if (opening.current && view.name === 'free') {
      opening.current = false;
      return;
    }
    opening.current = false;
    scene.current?.setView(view.name);
  }, [ready, view]);

  // Pictures for the spec sheet that goes to Paul. Each is made on its own, so one that fails (no WebGL, say)
  // leaves the others, and a sheet with no pictures at all still carries every number and colour.
  useImperativeHandle(ref, () => ({
    async specImages() {
      const images = {};
      try {
        Object.assign(images, flatViews(state, measures, logo, art));
      } catch {
        // No flat views.
      }
      try {
        images.drawing = await drawingImage(state, measures);
      } catch {
        // No drawing.
      }
      try {
        if (mode === '3d' && scene.current) {
          images.view = scene.current.capture('free', 1500, 600, 0.72);
          images.fins = scene.current.capture('fins', 1200, 600, 0.86);
        }
      } catch {
        // No 3D pictures.
      }
      // Far more than any real board needs (about 0.4 MB), and inside what the lead function accepts. If a set is
      // ever bigger, the pictures the sheet can best do without go first: every number and colour is still in it.
      const size = () => Object.values(images).reduce((n, s) => n + s.length, 0);
      for (const key of ['fins', 'view', 'drawing']) {
        if (size() > 2_000_000) delete images[key];
      }
      return images;
    },
  }), [state, measures, logo, art, mode]);

  const save = () => {
    const url = scene.current?.snapshot(`Paul Jeggels Designs   ${dims(state)}   ${litres(measures.volume)} L`);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pjd-board.png';
    a.click();
  };

  const flat = mode === 'flat' || drawing;

  return (
    <div
      ref={wrap}
      className="relative w-full h-full overflow-hidden select-none"
      style={{ background: 'radial-gradient(120% 90% at 50% 38%, #3b3531 0%, #26211e 45%, #1C1917 100%)' }}
      onPointerDown={() => setHint(false)}
    >
      <canvas
        ref={canvas}
        className={`absolute inset-0 w-full h-full outline-none transition-opacity duration-700 ${mode === '3d' && !flat ? 'opacity-100' : 'opacity-0 pointer-events-none'} cursor-grab active:cursor-grabbing`}
        aria-label="3D view of your board. Drag to turn it."
        role="img"
      />

      {flat && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pt-16 pb-24">
          <Blueprint state={state} measures={measures} className="w-full h-full" />
        </div>
      )}

      {mode !== '3d' && mode !== 'flat' && !drawing && (
        <p className="absolute inset-0 grid place-items-center text-white/60 text-xs font-bold tracking-[0.2em] uppercase font-body animate-pulse">
          Setting up the shaping bay
        </p>
      )}

      {/* Views */}
      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        <div className={`flex bg-black/35 backdrop-blur-sm border border-white/10 ${flat ? 'invisible' : ''}`} role="group" aria-label="Views">
          {VIEWS.map(([id, name]) => (
            <button key={id} type="button" onClick={() => onView(id)} aria-pressed={view.name === id} className={`${chip} ${view.name === id ? 'bg-pjd-teal text-pjd-dark' : 'text-white/70 hover:text-white'}`}>
              {name}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {mode !== 'flat' && (
            <button type="button" onClick={() => setDrawing((d) => !d)} aria-pressed={drawing} aria-label={drawing ? 'Show the 3D board' : 'Show the spec drawing'} title={drawing ? '3D board' : 'Spec drawing'} className={`${round} ${drawing ? '!bg-pjd-teal !text-pjd-dark' : ''}`}>
              {drawing ? <Rotate3d className="w-4 h-4" /> : <Ruler className="w-4 h-4" />}
            </button>
          )}
          {!flat && (
            <>
              <button type="button" onClick={() => scene.current?.zoomBy(1.18)} aria-label="Zoom out" className={`${round} hidden sm:grid`}><Minus className="w-4 h-4" /></button>
              <button type="button" onClick={() => scene.current?.zoomBy(0.85)} aria-label="Zoom in" className={`${round} hidden sm:grid`}><Plus className="w-4 h-4" /></button>
              <button type="button" onClick={save} aria-label="Save a picture of your board" title="Save a picture" className={round}><Camera className="w-4 h-4" /></button>
            </>
          )}
        </div>
      </div>

      {hint && mode === '3d' && !flat && (
        <p className="absolute left-1/2 -translate-x-1/2 top-16 text-white/60 text-[11px] font-bold tracking-[0.2em] uppercase font-body pointer-events-none">
          Drag to turn the board
        </p>
      )}
    </div>
  );
}
