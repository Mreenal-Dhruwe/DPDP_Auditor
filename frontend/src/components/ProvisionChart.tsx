// Interactive provision totals. A finding can cite more than one provision.
import { useMemo, useState } from "react";
import { compareProvisions, provisionsOf, SEVERITY_LABEL } from "../lib/findings";
import type { Finding, Severity } from "../types/contract";
import { SEVERITIES } from "../types/contract";
import { CountUp } from "../pages/overview/AnalyticsMotion";

type Kind = "act" | "rules";
interface Row {
  provision: string;
  count: number;
  bySeverity: Record<Severity, number>;
}

export function ProvisionChart({ findings, selected, onSelect }: {
  findings: Finding[];
  selected: string;
  onSelect: (provision: string) => void;
}) {
  const [kind, setKind] = useState<Kind>("act");
  const rows = useMemo(() => provisionRows(findings, kind), [findings, kind]);
  const max = Math.max(1, ...rows.map(row => row.count));
  return (
    <div className="audit-provisions">
      <div className="audit-chart-heading">
        <h2>Findings by DPDP provision</h2>
        <div className="audit-chart-tabs" role="group" aria-label="Provision type">
          <button aria-pressed={kind === "act"} onClick={() => setKind("act")}>Act sections</button>
          <button aria-pressed={kind === "rules"} onClick={() => setKind("rules")}>Rules</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="emptyrow">No findings cite {kind === "act" ? "an Act section" : "a Rule"}.</p>
      ) : (
        <div className="audit-columns provision-columns" role="group" aria-label="Filter by provision">
          {rows.map(({ provision, count, bySeverity }, index) => (
            <button key={provision} className="audit-column" aria-pressed={selected === provision}
              aria-label={`${provision}, ${count} findings`}
              title={SEVERITIES.filter(severity => bySeverity[severity]).map(severity => `${bySeverity[severity]} ${SEVERITY_LABEL[severity]}`).join(" · ")}
              onClick={() => onSelect(selected === provision ? "" : provision)}>
              <span className="audit-bar-slot" aria-hidden="true">
                <span className="audit-bar" style={{ height: `${(count / max) * 88}%` }}>
                  <b><CountUp value={count} delay={.27 + Math.min(index, 6) * .055} /></b>
                  <span className="audit-bar-fill" style={{ transitionDelay: `${230 + Math.min(index, 6) * 55}ms` }} />
                </span>
              </span>
              <span className="audit-axis-label">{provision}</span>
            </button>
          ))}
        </div>
      )}
      <div className="audit-provision-summary">
        <strong className="audit-stat-number tabular"><CountUp value={rows.length} delay={.24} /></strong>
        <span>{kind === "act" ? "Act sections cited" : "Rules cited"}</span>
      </div>
      {selected && <button className="audit-chart-clear" onClick={() => onSelect("")}>Clear {selected} filter</button>}
    </div>
  );
}

function provisionRows(findings: Finding[], kind: Kind): Row[] {
  const rows = new Map<string, Row>();
  for (const f of findings) {
    for (const p of provisionsOf(f)) {
      if (p.startsWith("Rule") !== (kind === "rules")) continue;
      const row = rows.get(p) ?? { provision: p, count: 0, bySeverity: Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number> };
      row.count += 1;
      row.bySeverity[f.severity] += 1;
      rows.set(p, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.count - a.count || compareProvisions(a.provision, b.provision));
}
