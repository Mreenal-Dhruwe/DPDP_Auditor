import { ChartPie } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { SEVERITY_LABEL } from "../lib/findings";
import { CONFIDENCES, SEVERITIES, type Report } from "../types/contract";

type ChartProps = { report: Report; board: string };

function share(count: number, total: number) {
  if (!total) return "—";
  const percent = count * 100 / total;
  if (percent > 0 && percent < 1) return "<1%";
  if (percent > 99 && percent < 100) return ">99%";
  return Math.round(percent) + "%";
}

export function Meter({ value, total }: { value: number; total: number }) {
  return <div className="report-meter" aria-hidden="true">
    <i style={{ width: (total ? value * 100 / total : 0) + "%" }} />
  </div>;
}

export function RuleProfile({ report, board }: ChartProps) {
  const fill = useId();
  const [selected, setSelected] = useState<string>();
  const counts = new Map<string, number>();
  for (const finding of report.findings) {
    counts.set(finding.rule_id, (counts.get(finding.rule_id) ?? 0) + 1);
  }
  const rows = Array.from(counts).sort(([a], [b]) => a.localeCompare(b));
  if (!rows.length) return <p className="profile-empty">No findings across the rules checked.</p>;

  const peak = Math.max(...counts.values());
  const ceiling = Math.ceil(peak / 4) * 4;
  const current = selected && counts.has(selected) ? selected : rows.find(([, count]) => count === peak)![0];
  const points = rows.map(([rule, count], index) => ({
    rule, count, x: 100 * (index + .5) / rows.length, y: 100 * (1 - count / ceiling),
  }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");

  return <div className="rule-profile">
    {[4, 3, 2, 1, 0].map(tick => (
      <div className="profile-axis" key={tick} style={{ top: (4 - tick) * 25 + "%" }}>
        <span>{ceiling * tick / 4}</span>
      </div>
    ))}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={fill} x2="0" y2="1">
          <stop stopColor="#c9c9d2" stopOpacity=".27" />
          <stop offset="1" stopColor="#c9c9d2" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,100 0,${points[0].y} ${line} 100,${points[points.length - 1].y} 100,100`} fill={`url(#${fill})`} />
      <polyline points={`0,${points[0].y} ${line} 100,${points[points.length - 1].y}`}
        fill="none" stroke="#c9c9d2" strokeWidth="1.45" vectorEffect="non-scaling-stroke" />
    </svg>
    {points.map(({ rule, count, x, y }) => (
      <Link key={rule} to={board + "?rule=" + encodeURIComponent(rule)}
        aria-label={`${rule}, ${count} findings`} data-selected={current === rule}
        onMouseEnter={() => setSelected(rule)} onFocus={() => setSelected(rule)}
        data-side={x > 50 ? "left" : "right"}>
        <i style={{ top: y + "%" }} />
        <span className="profile-value" style={{ top: Math.max(10, Math.min(83, y)) + "%" }}>
          {rule} <b>{count}</b>
        </span>
        <span className="profile-label">{rule.replace(/^DPDP-/, "")}</span>
      </Link>
    ))}
  </div>;
}

export function SeverityFlow({ report, board }: ChartProps) {
  const gradient = useId();
  const { total, by_severity: counts } = report.summary;
  const stages = [
    { label: "All findings", levels: SEVERITIES.slice() },
    { label: "Medium+", levels: SEVERITIES.slice(0, 3) },
    { label: "High+", levels: SEVERITIES.slice(0, 2) },
    { label: "Critical", levels: SEVERITIES.slice(0, 1) },
  ].map(stage => ({ ...stage, value: stage.levels.reduce((sum, level) => sum + counts[level], 0) }));

  // Each band holds its thickness at the column centre and eases into the next.
  function edge(scale: number) {
    const y = stages.map(({ value }) => 100 - (total ? value / total : 0) * scale);
    let path = `0 ${y[0]} H50`;
    for (let i = 1; i < y.length; i++) {
      const x = i * 100;
      path += ` C${x} ${y[i - 1]} ${x} ${y[i]} ${x + 50} ${y[i]}`;
    }
    return path + " H400";
  }

  return <div className="report-flow">
    <svg viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradient}>
          <stop stopColor="#c9c9d2" />
          <stop offset=".36" stopColor="#9a9aa6" />
          <stop offset=".7" stopColor="#63636e" />
          <stop offset="1" stopColor="#3e3e45" />
        </linearGradient>
      </defs>
      {[96, 85, 74].map((scale, index) => (
        <g key={scale} fill={["#3e3e45", "#63636e", `url(#${gradient})`][index]}>
          <path d={`M${edge(scale)} V101 H0 Z`} />
          <path d={`M${edge(-scale)} V99 H0 Z`} />
        </g>
      ))}
    </svg>
    {stages.map(({ label, levels, value }, index) => (
      <Link key={label} to={board + (index ? "?sev=" + levels.join(",") : "")}>
        <strong>{value.toLocaleString()}</strong>
        <b>{share(value, total)}</b>
        <span>{label}</span>
      </Link>
    ))}
  </div>;
}

// Draw one upward-facing sector, inset on both sides for rounded gutters.
function sector(angle: number) {
  const outer = 128;
  const half = angle * Math.PI / 360;
  const arc = (radius: number) => {
    const a = half - Math.asin(8 / radius);
    return [radius * Math.sin(a), -radius * Math.cos(a)];
  };
  const [x, y] = arc(outer);
  const [u, v] = arc(40);
  return `M${-x} ${y} A${outer} ${outer} 0 0 1 ${x} ${y} L${u} ${v} A40 40 0 0 0 ${-u} ${v} Z`;
}

export function DistributionPie({ report, board }: ChartProps) {
  const wheelId = useId();
  const [confidence, setConfidence] = useState(false);
  const [active, setActive] = useState<string>();
  const { total, by_severity } = report.summary;
  const groups = confidence
    ? CONFIDENCES.map(level => ({ level, count: report.findings.filter(f => f.confidence === level).length }))
    : SEVERITIES.map(level => ({ level, count: by_severity[level] }));
  const step = 360 / groups.length;
  const slice = sector(step);
  const selected = groups.findIndex(g => g.level === active);
  const gaze = selected * step * Math.PI / 180;
  const destination = board + (confidence ? "?conf=" : "?sev=");

  return <>
    <div className="distribution-head">
      <h2><ChartPie />Findings</h2>
      <div role="group" aria-label="Group findings by">
        {["Severity", "Confidence"].map((label, i) => (
          <button key={label} aria-pressed={confidence === Boolean(i)}
            onClick={() => { setActive(undefined); setConfidence(Boolean(i)); }}>{label}</button>
        ))}
      </div>
    </div>
    <div className="report-distribution">
      <svg key={String(confidence)} viewBox="-144 -144 288 288" aria-label="Finding groups">
        {groups.map(({ level, count }, i) => {
          const clipId = `${wheelId}-${level}`;
          const angle = i * step;
          const rad = angle * Math.PI / 180;
          // Clip the light face and its dark text together so contrast follows the sweep.
          const face = <>
            <path transform={`rotate(${angle})`} d={slice} />
            <text x={0} y={-4} transform={`translate(${100 * Math.sin(rad)} ${-100 * Math.cos(rad)})`}>
              <tspan>{count}</tspan>
              <tspan x="0" dy="14">{level[0].toUpperCase() + level.slice(1)}</tspan>
            </text>
          </>;
          return <Link key={level} to={destination + level}
            aria-label={`${level}, ${count} findings, ${share(count, total)}`}
            data-active={active === level} onMouseEnter={() => setActive(level)} onMouseLeave={() => setActive(undefined)}
            onFocus={() => setActive(level)} onBlur={() => setActive(undefined)}>
            <g className="wheel-slice" style={{ animationDelay: i * 85 + "ms" }}>
              {face}
              <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
                <circle className="wheel-radius" cx="0" cy="0" r="73" />
              </clipPath>
              <g className="wheel-fill" clipPath={`url(#${clipId})`} aria-hidden="true">
                {face}
              </g>
            </g>
          </Link>;
        })}
        <circle r="16" fill="#f2f2f5" />
        <g className="wheel-eyes" style={{ transform: selected < 0 ? "none" : `translate(${6 * Math.sin(gaze)}px, ${-6 * Math.cos(gaze)}px)` }}>
          <circle cx="-4" r="2.4" /><circle cx="4" r="2.4" />
        </g>
      </svg>
      <div className="distribution-key">{groups.map(({ level, count }) => (
        <Link key={level} to={destination + level}
          data-active={active === level} onMouseEnter={() => setActive(level)} onMouseLeave={() => setActive(undefined)}
          onFocus={() => setActive(level)} onBlur={() => setActive(undefined)}>
          {level}<b>{share(count, total)}</b>
        </Link>
      ))}</div>
    </div>
  </>;
}

export function SeverityGrid({ report, board }: ChartProps) {
  const cells = SEVERITIES.map(severity => CONFIDENCES.map(confidence =>
    report.findings.filter(f => f.severity === severity && f.confidence === confidence).length));
  const max = Math.max(1, ...cells.flat());

  return <>
    <table className="report-heat">
      <thead>
        <tr><th rowSpan={2} scope="col">Severity</th><th colSpan={3} scope="colgroup">Scanner confidence</th></tr>
        <tr>
        {CONFIDENCES.map(level => <th key={level} scope="col">{level}</th>)}
      </tr></thead>
      <tbody>{SEVERITIES.map((severity, row) => (
        <tr key={severity} className={`sev-${severity}`}>
          <th scope="row"><Link to={board + "?sev=" + severity}>{SEVERITY_LABEL[severity]}</Link></th>
          {CONFIDENCES.map((confidence, column) => {
            const count = cells[row][column];
            // A square root scale keeps rare findings visible alongside large clusters.
            const intensity = Math.sqrt(count / max);
            const value = <span>{count}</span>;
            return <td key={confidence} style={{ background: `color-mix(in srgb, #0e0e10, #f2f2f5 ${intensity * 100}%)`,
              color: intensity > .45 ? "#0e0e10" : "#f2f2f5" }}>
              {count ? <Link to={`${board}?sev=${severity}&conf=${confidence}`}
                aria-label={`${count} ${severity} findings with ${confidence} confidence`}>
                {value}
              </Link> : <div>{value}</div>}
            </td>;
          })}
        </tr>
      ))}</tbody>
    </table>
    <div className="heat-key">Fewer <i /> More</div>
  </>;
}
