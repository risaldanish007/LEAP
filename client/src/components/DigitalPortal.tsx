export function DigitalPortal() {
  const particles = Array.from({ length: 18 }, (_, index) => {
    const angle = (index / 18) * Math.PI * 2;
    return {
      x: 400 + Math.cos(angle) * 285,
      y: 260 + Math.sin(angle) * 158,
      radius: index % 4 === 0 ? 2.1 : 1.2,
    };
  });

  return (
    <div className="portal-stage" aria-hidden="true">
      <div className="portal-core" />
      <svg
        className="portal-geometry"
        viewBox="0 0 800 520"
        role="presentation"
      >
        <defs>
          <linearGradient id="portal-light" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f4f7ff" stopOpacity="0.04" />
            <stop offset="0.36" stopColor="#bef264" stopOpacity="0.52" />
            <stop offset="0.57" stopColor="#f4f7ff" stopOpacity="0.22" />
            <stop offset="0.82" stopColor="#a3e635" stopOpacity="0.4" />
            <stop offset="1" stopColor="#f4f7ff" stopOpacity="0.06" />
          </linearGradient>
          <radialGradient id="portal-depth">
            <stop offset="0" stopColor="#151b0d" stopOpacity="0.1" />
            <stop offset="0.68" stopColor="#06090d" stopOpacity="0.25" />
            <stop offset="1" stopColor="#d8eaff" stopOpacity="0.08" />
          </radialGradient>
        </defs>
        <ellipse
          cx="400"
          cy="260"
          rx="296"
          ry="169"
          fill="url(#portal-depth)"
        />
        <g className="portal-orbit portal-orbit-outer">
          <ellipse
            cx="400"
            cy="260"
            rx="304"
            ry="174"
            fill="none"
            stroke="url(#portal-light)"
            strokeWidth="1.2"
          />
          <ellipse
            cx="400"
            cy="260"
            rx="286"
            ry="160"
            fill="none"
            stroke="#b9d1e5"
            strokeOpacity="0.11"
            strokeWidth="5"
          />
          <path
            d="M112 235 A290 164 0 0 1 367 97"
            fill="none"
            stroke="#d9f99d"
            strokeOpacity="0.52"
            strokeWidth="1.4"
          />
          <path
            d="M464 104 A290 164 0 0 1 685 217"
            fill="none"
            stroke="#a3e635"
            strokeOpacity="0.38"
            strokeWidth="2"
          />
        </g>
        <g className="portal-orbit portal-orbit-inner">
          <ellipse
            cx="400"
            cy="260"
            rx="252"
            ry="140"
            fill="none"
            stroke="url(#portal-light)"
            strokeOpacity="0.52"
            strokeWidth="1"
          />
          <ellipse
            cx="400"
            cy="260"
            rx="228"
            ry="125"
            fill="none"
            stroke="#dce8f1"
            strokeOpacity="0.12"
            strokeWidth="1"
          />
          <path
            d="M177 282 A226 124 0 0 0 354 383"
            fill="none"
            stroke="#d9f99d"
            strokeOpacity="0.36"
            strokeWidth="2.5"
          />
          <path
            d="M468 138 A226 124 0 0 1 626 224"
            fill="none"
            stroke="#a3e635"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
        </g>
        <g className="portal-particle-orbit">
          {particles.map((particle, index) => (
            <circle
              cx={particle.x}
              cy={particle.y}
              r={particle.radius}
              fill="#d9f99d"
              fillOpacity={index % 3 === 0 ? "0.58" : "0.28"}
              key={index}
            />
          ))}
        </g>
        <ellipse
          cx="400"
          cy="260"
          rx="196"
          ry="104"
          fill="none"
          stroke="#e3eff8"
          strokeOpacity="0.1"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}
