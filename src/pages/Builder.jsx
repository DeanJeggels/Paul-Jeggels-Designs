import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';

// The builder itself (controls, shape maths and the 3D view) is fetched after
// the page is on screen. It is the heaviest thing on the site and no other
// page needs it, so none of it is in the main bundle. What is prerendered is
// this shell: the heading, the copy and a placeholder of the same size.
const Placeholder = ({ failed }) => (
  <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(400px,30vw)] lg:h-[calc(100vh-11rem)] lg:min-h-[540px] lg:max-h-[980px] border-y border-white/10">
    <div
      className="h-[40svh] min-h-[260px] lg:h-auto grid place-items-center"
      style={{ background: 'radial-gradient(120% 90% at 50% 38%, #3b3531 0%, #26211e 45%, #1C1917 100%)' }}
    >
      {failed ? (
        <p className="text-white/70 text-sm text-center max-w-sm px-6 font-body">
          The builder did not load. Check your connection and refresh the page, or{' '}
          <Link to="/contact/" className="underline text-white hover:text-pjd-teal transition-colors">send Paul your spec the usual way</Link>.
        </p>
      ) : (
        <p className="text-white/60 text-xs font-bold tracking-[0.2em] uppercase font-body animate-pulse">Setting up the shaping bay</p>
      )}
    </div>
    <div className="hidden lg:block border-l border-white/10" />
  </div>
);

const NOTES = [
  {
    title: 'Pick a Shape',
    text: 'Shortboard, hybrid, fish, step-up, mid-length or longboard. Each one starts at a standard size, so you can change as much or as little as you like.',
  },
  {
    title: 'Set It Up',
    text: 'Length, width, thickness, tail and fins. The volume in litres is measured from the 3D shape and updates as you go. Then the fun part: tints, rails, bands, swirls, pinlines and your own artwork.',
  },
  {
    title: 'Send It to Paul',
    text: 'He gets the exact board you built, checks it against your height, weight and the waves you surf, and comes back with a quote within 24 hours. Then he shapes it by hand in Jeffreys Bay.',
  },
];

const Builder = () => {
  const [App, setApp] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    import('../builder/BuilderApp.jsx')
      .then((m) => !gone && setApp(() => m.default))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-pjd-dark pt-[72px]">
      <header className="max-w-[1800px] mx-auto px-5 lg:px-8 py-4 lg:py-5 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-2">
        <div>
          <p className="text-pjd-teal text-[11px] font-bold tracking-[0.25em] uppercase mb-1.5 font-body">3D Board Builder</p>
          <h1 className="text-3xl lg:text-4xl font-bold text-white leading-none font-display">Build Your Board.</h1>
        </div>
        <p className="text-white/60 text-sm max-w-xl font-body lg:text-right">
          Shape it, size it, colour it. Paul gets the exact board and comes back to you with a quote.
        </p>
      </header>

      <div className="max-w-[1800px] mx-auto">{App ? <App /> : <Placeholder failed={failed} />}</div>

      <section className="max-w-7xl mx-auto px-6 py-20 lg:py-24">
        <p className="text-pjd-teal text-xs font-bold tracking-[0.25em] uppercase mb-10 font-body">How the Builder Works</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          {NOTES.map((n, i) => (
            <div key={n.title} className="flex flex-col gap-4">
              <p className="text-pjd-teal text-5xl leading-none font-display">0{i + 1}</p>
              <h2 className="text-white text-xl font-bold font-display">{n.title}</h2>
              <p className="text-white/60 text-sm leading-relaxed font-body">{n.text}</p>
            </div>
          ))}
        </div>
        <p className="text-white/60 text-sm leading-relaxed max-w-3xl mt-14 font-body">
          Treat the builder as a starting point. The outlines, rocker and volume are drawn from standard shapes, and every board that leaves the workshop is still shaped and glassed by hand. Not sure what suits you?{' '}
          <Link to="/contact/" className="text-pjd-teal underline hover:text-white transition-colors">Ask Paul</Link>, or look through{' '}
          <Link to="/gallery/" className="text-pjd-teal underline hover:text-white transition-colors">boards he has already shaped</Link>{' '}
          for ideas.
        </p>
      </section>
    </div>
  );
};

export default Builder;
