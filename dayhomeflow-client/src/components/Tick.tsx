/** A tick that draws itself. */
function Tick() {
  return (
    <svg className="tick" viewBox="0 0 20 20" aria-hidden="true">
      <path pathLength={1} d="M4 10.500 8.200 15 16 5.500" />
    </svg>
  );
}

export default Tick;
