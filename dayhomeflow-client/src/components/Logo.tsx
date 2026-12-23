function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 13.2 16 2.5l13 10.7V29H3z" fill="var(--logo-house, var(--navy))" />
        <path
          d="m9.5 18.2 4.6 4.6 8.6-9.4"
          fill="none"
          stroke="var(--logo-tick, var(--canola))"
          strokeWidth="3.6"
          strokeLinecap="square"
        />
      </svg>
      DayhomeFlow
    </span>
  );
}

export default Logo;
