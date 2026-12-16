import { ArrowRight, LockKeyhole } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import type { SampleInfo } from "../api";
import { formatDate, SEVERITY_LABEL } from "../lib/findings";
import { SEVERITIES } from "../types/contract";
import "./sample-report-card.css";

const chassis = "M24 1 H177 C196 1 204 7 212 16 C220 25 229 30 247 30 H376 Q399 30 399 53 V259 Q399 283 375 283 H25 Q1 283 1 259 V25 Q1 1 24 1Z";
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const severityCode = { critical: "Crit", high: "High", medium: "Med", low: "Low", info: "Info" };

function severityProfile({ total, by_severity: { critical, high } }: SampleInfo) {
  const criticalShare = total ? critical / total : 0;
  if (critical >= 12 || (critical >= 5 && criticalShare >= .5)) return "extreme";
  if (critical >= 6 || (critical >= 3 && criticalShare >= .35)) return "elevated";
  if (critical * 2 + high >= 18 || (high >= 3 && high > total / 2 && !critical)) return "mixed";
  return "contained";
}

export function SampleReportCard({ sample }: { sample: SampleInfo }) {
  const id = useId();
  const { target, total, by_severity, generated_at } = sample;
  const severities = SEVERITIES.filter((severity) => by_severity[severity] > 0);
  const date = new Date(generated_at);
  const saved = Number.isNaN(date.getTime()) ? generated_at : shortDate.format(date);

  return <li>
    <Link to={`/samples/${sample.name}`} className="samplecard" data-profile={severityProfile(sample)}>
      <svg className="samplecard-chassis" viewBox="0 0 400 284" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-surface`} x2=".28" y2="1">
            <stop stopColor="#101114" />
            <stop offset=".52" stopColor="var(--bg)" />
            <stop offset="1" stopColor="#060709" />
          </linearGradient>
          <linearGradient id={`${id}-rim`} x2=".43" y2="1">
            <stop stopColor="#3a3b43" />
            <stop offset=".42" stopColor="#222329" />
            <stop offset="1" stopColor="#191b20" />
          </linearGradient>
          <radialGradient id={`${id}-bleed`} cx=".5" cy=".76" r=".58" gradientTransform="translate(0 .42) scale(1 .48)">
            <stop className="samplecard-glow-stop" stopOpacity=".72" />
            <stop className="samplecard-glow-stop" offset="1" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d={chassis} fill={`url(#${id}-surface)`} stroke={`url(#${id}-rim)`} vectorEffect="non-scaling-stroke" />
        <path className="samplecard-bleed" d={chassis} fill={`url(#${id}-bleed)`} />
        <path className="samplecard-specular" d={chassis} pathLength="100" vectorEffect="non-scaling-stroke" />
        <path className="samplecard-outline" d={chassis} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="samplecard-status">
        <LockKeyhole aria-hidden="true" />
        <span aria-hidden="true">Sample</span>
        <span className="sr-only">Saved sample, not your scan</span>
      </span>
      <span className="samplecard-identity">
        <strong className="samplecard-title" title={target}>{target}</strong>
        <span className="samplecard-readout"><b className="tabular">{total}</b> <span>findings</span></span>
      </span>
      <span className="samplecard-telemetry">
        <span className="samplecard-gauge" aria-hidden="true">
          {severities.map((severity) => (
            <span key={severity} data-severity={severity} style={{ flexGrow: by_severity[severity] }} />
          ))}
        </span>
        {severities.length > 0 && (
          <span className="samplecard-breakdown">
            {severities.slice(0, 3).map((severity) => (
              <span key={severity}>
                <span aria-hidden="true">{severityCode[severity]}</span>
                <span className="sr-only">{SEVERITY_LABEL[severity]} </span>{" "}
                <b className="tabular">{by_severity[severity]}</b>
              </span>
            ))}
          </span>
        )}
        {severities.length > 3 && (
          <span className="sr-only">
            {severities.slice(3).map((severity) => `${SEVERITY_LABEL[severity]} ${by_severity[severity]}`).join(", ")}
          </span>
        )}
      </span>
      <span className="samplecard-footer">
        <time className="samplecard-meta" dateTime={generated_at} title={formatDate(generated_at)}>{saved}</time>
        <span className="samplecard-open">
          Open <span className="sr-only">the saved report</span>
          <span className="samplecard-arrow"><ArrowRight aria-hidden="true" /></span>
        </span>
      </span>
    </Link>
  </li>;
}
