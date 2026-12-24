interface Props {
  value: number;
  label: string;
  color: string;
}

export default function Gauge({ value, label, color }: Props) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0, value));
  const shown = Math.min(99, Math.max(1, Math.round(pct * 100)));
  return (
    <div className="gauge" role="img" aria-label={`${shown} percent chance of finding a spot, ${label}`}>
      <svg viewBox="0 0 132 132" width="132" height="132">
        <circle cx="66" cy="66" r={r} fill="none" stroke="#e5e9f0" strokeWidth="12" />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          transform="rotate(-90 66 66)"
        />
        <text x="66" y="65" textAnchor="middle" className="gauge-num">
          {shown}%
        </text>
        <text x="66" y="86" textAnchor="middle" className="gauge-sub">
          chance
        </text>
      </svg>
    </div>
  );
}
