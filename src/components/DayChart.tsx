import { statusFor } from '../model';

interface Props {
  values: number[];
  hour: number;
  onSelect: (hour: number) => void;
}

export default function DayChart({ values, hour, onSelect }: Props) {
  return (
    <div className="chart" role="group" aria-label="Chance of a free spot by hour">
      <div className="bars">
        {values.map((v, h) => {
          const st = statusFor(v);
          const label = `${String(h).padStart(2, '0')}:00`;
          return (
            <button
              key={h}
              type="button"
              className={`bar ${h === hour ? 'bar-on' : ''}`}
              onClick={() => onSelect(h)}
              title={`${label} — ${Math.round(v * 100)}% likely (${st.label})`}
              aria-label={`${label}, ${Math.round(v * 100)} percent, ${st.label}`}
              aria-pressed={h === hour}
            >
              <span className="bar-fill" style={{ height: `${Math.max(6, Math.round(v * 100))}%`, background: st.color }} />
            </button>
          );
        })}
      </div>
      <div className="axis" aria-hidden="true">
        <span>0h</span>
        <span>6h</span>
        <span>12h</span>
        <span>18h</span>
        <span>23h</span>
      </div>
    </div>
  );
}
