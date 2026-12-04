import { formatRatio, ratioAtPosition, ratioColour, ratioHue, sliderPosition } from '../logic/ratio'
import { SectionSettings } from './PrColumn'

// Built from ratioHue so the track matches the dot, the number and the graph exactly.
const TRACK_BACKGROUND = `linear-gradient(90deg, ${Array.from({ length: 21 }, (_, i) => {
  const hue = ratioHue(ratioAtPosition(i / 20))
  return `hsl(${hue.toFixed(0)} 85% 55% / 0.85) ${i * 5}%`
}).join(', ')})`

interface Props {
  ratio: number | null
  reviewed: number
  raised: number
  days: number
  onSettings: () => void
}

const TICKS = [
  { at: 0, label: '¼' },
  { at: 0.25, label: '½' },
  { at: 0.5, label: '1' },
  { at: 0.75, label: '2' },
  { at: 1, label: '4' },
]

export function RatioSlider({ ratio, reviewed, raised, days, onSettings }: Props) {
  const pos = sliderPosition(ratio) * 100
  const colour = ratioColour(ratio)

  return (
    <section className="ratio" style={{ '--c': colour } as React.CSSProperties}>
      <div className="ratio-head">
        <span className="section-label">Review ratio</span>
        <span className="muted small ratio-summary">
          {raised} raised · {reviewed} reviewed · last {days} working days
          <SectionSettings onClick={onSettings} title="ratio window" small />
        </span>
      </div>
      <div className="ratio-track" style={{ background: TRACK_BACKGROUND }}>
        {TICKS.map((t) => (
          <div key={t.at} className="ratio-tick" style={{ left: `${t.at * 100}%` }}>
            <span>{t.label}</span>
          </div>
        ))}
        <div className="ratio-marker" style={{ left: `${pos}%` }}>
          <div className="ratio-value">{formatRatio(ratio)}</div>
          <div className="ratio-dot" />
        </div>
      </div>
    </section>
  )
}
