import { ratioAtPosition, ratioColour, sliderPosition } from "../logic/ratio";

type Point = { x: number; y: number };

const GRADIENT_STOPS = Array.from({ length: 21 }, (_, i) => i * 5);

// Catmull-Rom spline through the points as cubic Béziers.
function smoothPath(pts: Point[]): string {
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [
      pts[i - 1] ?? pts[i],
      pts[i],
      pts[i + 1],
      pts[i + 2] ?? pts[i + 1],
    ];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p2.x} ${p2.y}`;
  }
  return d;
}

/**
 * Rolling review ratio drawn faintly behind the PR columns: now at the top, older working days further down,
 * using the same horizontal scale as the slider so the line flows out of the slider's dot.
 */
export function RatioGraph({ history }: { history: (number | null)[] }) {
  if (history.length < 2) return null;
  const last = history.length - 1;
  const points = history.map((r, i) =>
    r === null ? null : { x: sliderPosition(r) * 100, y: (i / last) * 100, r },
  );

  // Days with nothing raised or reviewed have no ratio, so break the line there.
  const segments: Point[][] = [[]];
  for (const p of points) {
    if (p) segments[segments.length - 1].push(p);
    else if (segments[segments.length - 1].length) segments.push([]);
  }
  const lines = segments.filter((s) => s.length > 1).map(smoothPath);
  const weeks = [5, 10, 15, 20].filter((d) => d < last);

  return (
    <>
      <div className="rg-labels" aria-hidden>
        {weeks.map((d, i) => (
          <span key={d} style={{ "--y": d / last } as React.CSSProperties}>
            {i + 1} week{i ? "s" : ""} ago
          </span>
        ))}
      </div>
      <svg
        className="ratio-graph"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          {/* Horizontal, so each part of the line takes the colour of the slider track directly above it. */}
          <linearGradient
            id="ratio-graph-colour"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="100"
            y2="0"
          >
            {GRADIENT_STOPS.map((x) => (
              <stop
                key={x}
                offset={`${x}%`}
                stopColor={ratioColour(ratioAtPosition(x / 100))}
              />
            ))}
          </linearGradient>
        </defs>
        {[25, 50, 75].map((x) => (
          <line
            key={x}
            className="rg-guide"
            x1={x}
            x2={x}
            y1={0}
            y2={100}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {weeks.map((d) => (
          <line
            key={d}
            className="rg-week"
            x1={0}
            x2={100}
            y1={(d / last) * 100}
            y2={(d / last) * 100}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {lines.map((d, i) => (
          <path
            key={`g${i}`}
            className="rg-glow"
            d={d}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {lines.map((d, i) => (
          <path
            key={`l${i}`}
            className="rg-line"
            d={d}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {points.map(
          (p, i) =>
            p && (
              // A zero-length path with round caps draws an undistorted dot despite preserveAspectRatio="none".
              <path
                key={`d${i}`}
                className={`rg-dot ${i === 0 ? "now" : ""}`}
                d={`M ${p.x} ${p.y} l 0 0`}
                stroke={ratioColour(p.r)}
                vectorEffect="non-scaling-stroke"
              />
            ),
        )}
      </svg>
    </>
  );
}
