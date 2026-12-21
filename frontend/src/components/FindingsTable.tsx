// Shared controls for the Overview map and list. Both use the same filtered order.
import { ArrowUpRight, Bell, ChevronLeft, ChevronRight, CircleUserRound, Database, FileCode2, FileText,
  Fingerprint, Globe, KeyRound, List, LockKeyhole, Network, ScrollText, Search, Server, ShieldCheck,
  SlidersHorizontal, Timer, X, type LucideIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { compareProvisions, countBy, describeLocation, EMPTY_FILTERS, isFiltered, provisionsOf, SEVERITY_LABEL, type Filters } from "../lib/findings";
import { useReviews } from "../lib/reviews";
import type { Finding } from "../types/contract";
import { CONFIDENCES, SEVERITIES } from "../types/contract";
import { ConfidenceMeter, SeverityBadge } from "./ui";

export function FindingFilters({ findings, filters, list, onChange }: {
  findings: Finding[];
  filters: Filters;
  list: boolean;
  onChange: (f: Filters, list?: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const categories = useMemo(() => countBy(findings, (f) => f.category), [findings]);
  const rules = useMemo(() => countBy(findings, (f) => f.rule_id).sort((a, b) => a[0].localeCompare(b[0])), [findings]);
  const provisions = useMemo(() => countBy(findings, provisionsOf).sort((a, b) => compareProvisions(a[0], b[0])), [findings]);
  const titles = useMemo(() => new Map(findings.map((f) => [f.rule_id, f.title])), [findings]);
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const { severities, query, category, rule, provision, confidence } = filters;
  const scope = category ? findings.filter(f => f.category === category) : findings;
  const extra = [query, category, rule, provision, confidence].filter(Boolean);

  return (
    <div className="audit-filters">
      <div className="audit-tools">
        <div className="audit-severities" role="group" aria-label="Severity">
          <button aria-pressed={!severities.length} onClick={() => set({ severities: [] })}>All <b>{scope.length}</b></button>
          {SEVERITIES.map((s) => {
            const on = severities.includes(s);
            return (
              <button key={s} aria-pressed={on} className={`sev-${s}`}
                onClick={() => set({ severities: on ? severities.filter(x => x !== s) : [...severities, s] })}>
                <i />{SEVERITY_LABEL[s]} <b>{scope.filter(f => f.severity === s).length}</b>
              </button>
            );
          })}
        </div>
        <div className="audit-modes">
          <button aria-expanded={expanded} aria-controls="audit-filter-panel" onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal /> Filters {extra.length > 0 && <b>{extra.length}</b>}
          </button>
          <div role="group" aria-label="Finding view">
            <button aria-pressed={!list} onClick={() => onChange(filters, false)}><Network /> Map</button>
            <button aria-pressed={list} onClick={() => onChange(filters, true)}><List /> List</button>
          </div>
        </div>
      </div>
      <div className="audit-fold" data-open={expanded} id="audit-filter-panel" inert={!expanded}>
        <div>
          <div className="audit-fields">
            <label className="search">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Search findings" placeholder="Search file, rule or text" value={query} onChange={(e) => set({ query: e.target.value })} />
            </label>
            <select aria-label="Filter the overview by category" value={category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">All categories</option>
              {categories.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
            </select>
            <select aria-label="Rule" value={rule} onChange={(e) => set({ rule: e.target.value })}>
              <option value="">All rules</option>
              {rules.map(([id, n]) => <option key={id} value={id}>{id} · {titles.get(id)} ({n})</option>)}
            </select>
            <select aria-label="Provision" value={provision} onChange={(e) => set({ provision: e.target.value })}>
              <option value="">All provisions</option>
              {provisions.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
            </select>
            <select aria-label="Confidence" value={confidence} onChange={(e) => set({ confidence: e.target.value as Filters["confidence"] })}>
              <option value="">Any confidence</option>
              {CONFIDENCES.map(c => <option key={c} value={c}>{c} confidence</option>)}
            </select>
          </div>
        </div>
      </div>
      {isFiltered(filters) && (
        <div className="audit-applied">
          {!expanded && extra.map((value, i) => <span key={i}>{value}</span>)}
          <button onClick={() => onChange(EMPTY_FILTERS)}><X size={13} /> Clear filters</button>
        </div>
      )}
    </div>
  );
}

const ruleIcons: Record<string, LucideIcon> = {
  SEC: ShieldCheck, CON: Fingerprint, RET: Timer, CH: CircleUserRound, TP: Globe,
  RT: Database, NOT: FileText, BR: Bell, "SEC-001": ScrollText, "SEC-002": Database,
  "SEC-003": LockKeyhole, "SEC-004": KeyRound, "SEC-006": Network, "SEC-008": Server, "SEC-010": Timer,
};

export function RuleIcon({ finding }: { finding: Finding }) {
  const id = finding.rule_id.replace(/^DPDP-/, "");
  const Icon = ruleIcons[id] ?? ruleIcons[id.split("-")[0]] ?? FileCode2;
  return <Icon aria-hidden />;
}

const PAGE = 12;

export function FindingsTable({ findings, total, list, onInspect }: {
  findings: Finding[];
  total: number;
  list: boolean;
  onInspect: (finding: Finding) => void;
}) {
  const { statusOf } = useReviews();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(0);
  const table = useRef<HTMLDivElement>(null);
  // Show one example per rule so repeated hits in a single file don't take all five cards.
  const featured: Finding[] = [];
  if (!list) {
    for (const f of findings) {
      if (!featured.some(x => x.rule_id === f.rule_id)) featured.push(f);
      if (featured.length === 5) break;
    }
  }
  const rows = findings.filter(f => !featured.includes(f));
  const pages = Math.ceil(rows.length / PAGE);
  const turn = (next: number) => {
    setPage(next);
    table.current?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  };

  return (
    <section className="findings-table audit-results">
      <div className="between">
        <h2 className="type-pixel">Findings in scope</h2>
        <span aria-live="polite">Showing {findings.length} of {total} finding{total === 1 ? "" : "s"}</span>
      </div>
      {featured.length > 0 && (
        <div className="audit-featured" aria-label="Featured findings, one per rule">
          {featured.map(f => (
            <button key={f.id} onClick={() => onInspect(f)} title={describeLocation(f)}>
              <span className="between mono">{f.rule_id}<ArrowUpRight size={16} /></span>
              <RuleIcon finding={f} />
              <strong>{f.title}</strong>
              <span className="audit-file mono">{describeLocation(f).split("/").pop()}</span>
              <SeverityBadge severity={f.severity} />
            </button>
          ))}
        </div>
      )}
      {!findings.length && <p className="emptyrow">{total ? "No findings match these filters." : "The scan reported no findings for the rules it checks."}</p>}
      {rows.length > 0 && (
        <div ref={table} className="audit-rows">
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Finding</th><th scope="col">Severity</th>
                  <th scope="col" className="wide">Location</th><th scope="col" className="wide">Provision</th>
                  <th scope="col" className="wide">Confidence</th><th scope="col" className="wide">Review</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * PAGE, (page + 1) * PAGE).map(f => (
                  <tr key={f.id} onClick={() => onInspect(f)}>
                    <td>
                      <button className="rowtitle" onClick={e => { e.stopPropagation(); onInspect(f); }}>{f.title}</button>
                      <small className="mono">{f.rule_id}</small>
                      <small className="narrowonly mono">{describeLocation(f)}</small>
                    </td>
                    <td><SeverityBadge severity={f.severity} /><span className="narrowonly"><ConfidenceMeter confidence={f.confidence} /></span></td>
                    <td className="wide mono location">{describeLocation(f)}</td>
                    <td className="wide"><span className="chips">{provisionsOf(f).map(p => <span key={p} className="chip law">{p}</span>)}</span></td>
                    <td className="wide"><ConfidenceMeter confidence={f.confidence} /></td>
                    <td className="wide review">{statusOf(f.id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && <div className="audit-pager tabular">
            <button className="icon-btn" aria-label="Previous page" disabled={!page} onClick={() => turn(page - 1)}><ChevronLeft /></button>
            {page + 1} / {pages}
            <button className="icon-btn" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}><ChevronRight /></button>
          </div>}
        </div>
      )}
    </section>
  );
}
