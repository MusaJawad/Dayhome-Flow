// Cut-paper landscapes for the homepage: one prairie day from sunrise to night.
// Everything here is decoration, so it is hidden from screen readers.

const flowers = Array.from({ length: 90 }, (_, i) => {
  // A fixed scatter: rows get larger and further apart toward the viewer.
  const row = i % 6;
  const x = ((i * 137.5 + row * 41) % 1440) + 8;
  return { x, y: 56 + row * row * 9 + ((i * 7) % 11), r: 2 + row * 1.15 };
});

const stars = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 197.3 + 60) % 1440,
  y: (i * 83.7 + 24) % 430,
  r: 1.4 + (i % 4) * 0.8
}));

export function Sunrise() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="sun" />
      <svg className="layer peaks" viewBox="0 0 1440 300" preserveAspectRatio="none">
        <path d="M0 300V190l86-62 58 40 96-108 74 82 62-46 88 74 104-118 92 104 70-52 84 66 118-128 82 92 72-40 96 82 90-96 78 74 90-54v200z" />
        <path className="snow" d="m240 60-37 42 22-6 15 14 18-16 20 8zM568 52l-34 39 20-5 14 13 17-15 18 7zM932 42l-39 42 23-6 15 14 17-15 21 7z" />
      </svg>
      <svg className="layer foothills" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d="M0 220V96C180 20 330 34 520 88s330 44 500-14 300-46 420 4v142z" />
      </svg>
      <svg className="layer pasture" viewBox="0 0 1440 220" preserveAspectRatio="none">
        <path d="M0 220V60c220 62 400 66 640 26S1160 6 1440 70v150z" />
      </svg>
      <div className="layer meadow">
        <svg viewBox="0 0 1440 300" preserveAspectRatio="xMidYMin slice">
          <path d="M0 300V46C260 4 520 6 760 30s460 28 680-12v282z" />
          {flowers.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.r} />)}
        </svg>
      </div>
    </div>
  );
}

export function Clouds() {
  return (
    <div className="scene" aria-hidden="true">
      {["one", "two", "three"].map((name) => (
        <svg key={name} className={`cloud cloud-${name}`} viewBox="0 0 320 120">
          <path d="M34 120a34 34 0 0 1 2-68 58 58 0 0 1 104-24 48 48 0 0 1 78 18 40 40 0 0 1 58 14 31 31 0 0 1 12 60z" />
        </svg>
      ))}
    </div>
  );
}

export function Sunset() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="low-sun" />
      <svg className="layer stubble" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path className="far" d="M0 320V70c260-44 500-34 760 6s460 26 680-26v270z" />
        <path className="near" d="M0 320V170c300-40 560-10 800 10s440 0 640-40v180z" />
      </svg>
      {["one", "two", "three"].map((name) => (
        <svg key={name} className={`bale bale-${name}`} viewBox="0 0 120 100">
          <path fill="#e9a72c" d="M40 4h42c20 0 34 20 34 46S102 96 82 96H40z" />
          <ellipse cx="40" cy="50" rx="34" ry="46" fill="#ffcb2e" />
          <path fill="none" stroke="#c9861a" strokeWidth="4" strokeLinecap="round" d="M40 50c4-8 12 0 8 10s-20 8-22-8 10-32 24-26 20 26 14 42" />
        </svg>
      ))}
    </div>
  );
}

export function Night() {
  return (
    <div className="scene" aria-hidden="true">
      <svg className="stars" viewBox="0 0 1440 460" preserveAspectRatio="xMidYMin slice">
        {stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} className={i % 5 === 0 ? "twinkle" : undefined} />)}
      </svg>
      <div className="moon" />
    </div>
  );
}

/** The dayhome at the end of the day, with the lights still on. */
export function HouseHill() {
  return (
    <svg className="house-hill" viewBox="0 0 1440 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path className="hill-far" d="M0 260V150c240-70 420-60 660-18s520 26 780-42v170z" />
      <g className="house">
        <path className="house-chimney" d="M758 42h20v44h-20z" />
        <path className="house-wall" d="M640 104h150v96H640z" />
        <path className="house-roof" d="m618 112 97-78 97 78z" />
        <path className="house-light" d="M660 128h34v30h-34zM736 128h34v30h-34z" />
        <path className="house-door" d="M702 146h26v54h-26z" />
      </g>
      <path className="hill-near" d="M0 260v-64c300 34 480-26 760-22s440 46 680 2v84z" />
    </svg>
  );
}
