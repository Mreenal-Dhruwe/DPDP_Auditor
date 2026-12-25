// Both report routes share this workspace. The URL keeps filters, presentation and selection.
import { ArrowRight, ArrowUpRight, Columns3, FileChartColumn, Fingerprint, ListChecks, ShieldCheck } from "lucide-react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { FindingFilters, FindingsTable } from "../components/FindingsTable";
import { ProvisionChart } from "../components/ProvisionChart";
import { Heading } from "../components/ui";
import { applyFilters, countBy, formatDate, piiLabel, readFilters, SEVERITY_LABEL, writeFilters, type Filters } from "../lib/findings";
import { STATUSES, useReviews } from "../lib/reviews";
import { isSample } from "../lib/scope";
import { expiryOf } from "../lib/session";
import type { Finding, Severity } from "../types/contract";
import { SEVERITIES } from "../types/contract";
import { scanBase } from "../lib/paths";
import { useScan } from "./ScanLayout";
import { OverviewActionDock, type DockPanel } from "./overview/RubberDock";
import { FindingMap } from "./overview/FindingMap";
import { FindingInspector } from "./overview/FindingInspector";
import { AnalyticsCard, AnalyticsDial, CountUp } from "./overview/AnalyticsMotion";
import { useOverviewReducedMotion } from "./overview/useOverviewReducedMotion";
import "./overview/overview.css";

const KIND_LABEL: Record<string, string> = {
  python: "Python",
  javascript: "JavaScript",
  typescript: "TypeScript",
  templates: "Templates",
  sql: "SQL",
  config: "Config",
  other: "Other",
};

const Results = memo(FindingsTable);
const FiltersBar = memo(FindingFilters);

export function Overview() {
  const { scanId, report } = useScan();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const reduced = useOverviewReducedMotion();
  const list = params.get("view") === "list";
  const [panel, setPanel] = useState<DockPanel>();
  const requested = readFilters(params);
  const filterKey = writeFilters({ ...requested, severities: requested.severities.slice(0, 1) }).toString();
  const filters = useMemo(() => readFilters(new URLSearchParams(filterKey)), [filterKey]);
  const inCategory = useMemo(() => filters.category
    ? report.findings.filter((f) => f.category === filters.category)
    : report.findings, [report, filters.category]);
  const inView = useMemo(() => applyFilters(report.findings, filters), [report, filters]);
  const id = params.get("finding");
  const index = id ? inView.findIndex(f => f.id === id) : -1;
  const current = inView[index];
  const controls = useRef<HTMLDivElement>(null);

  const update = useCallback((next: Filters, asList = list) => {
    const query = writeFilters(next);
    if (asList) query.set("view", "list");
    navigate({ search: query.toString() }, { replace: true });
  }, [navigate, list]);

  // Opening the inspector changes the URL, but the underlying controls and results
  // still represent the same query. Keep their callbacks stable through paging.
  const openFinding = useCallback((finding: Finding) => {
    const query = new URLSearchParams(filterKey);
    if (list) query.set("view", "list");
    query.set("finding", finding.id);
    navigate({ search: query.toString() }, { state: { fromOverview: true } });
  }, [filterKey, list, navigate]);

  function inspect(f: Finding) {
    const query = new URLSearchParams(params);
    query.set("finding", f.id);
    setParams(query, { replace: true, state: location.state });
  }

  function close() {
    if (location.state?.fromOverview) navigate(-1);
    else update(filters);
  }

  const showMatches = useCallback((patch: Partial<Filters>, asList = list) => {
    setPanel(undefined);
    update({ ...filters, ...patch }, asList);
    controls.current?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  }, [filters, list, reduced, update]);

  const showRule = useCallback((rule: string) => showMatches({ rule }, true), [showMatches]);

  return (
    <section className="page audit-overview">
      <Heading
        eyebrow={isSample(scanId) ? "Saved sample · Audit overview" : "Audit overview"}
        title={report.target}
        sub={<>
          {formatDate(report.generated_at)} · {report.files_scanned.toLocaleString()} files · rules v{report.rules_version}
          {!isSample(scanId) && <ExpiryNote scanId={scanId} />}
        </>}
      >
        <OverviewActionDock>
          <Link draggable={false} to={`${scanBase(scanId)}/findings`}><Columns3 /> Review board</Link>
          <Link draggable={false} to={`${scanBase(scanId)}/report`}><FileChartColumn /> Report and exports <ArrowUpRight /></Link>
        </OverviewActionDock>
      </Heading>

      <FindingInspector findings={inView} index={index} onChange={inspect} onClose={close} />
      <div ref={controls} className="audit-explorer">
        <FiltersBar findings={report.findings} filters={filters} list={list} onChange={update} panel={panel} setPanel={setPanel} />
        {!list && (
          <FindingMap key={filterKey} findings={inView} inspecting={!!current} onInspect={openFinding}
            onList={showRule} panel={panel === "rules" || panel === "summary" ? panel : undefined} setPanel={setPanel} />
        )}
        <Results key={`${filterKey}:${list}`} findings={inView} total={report.summary.total}
          list={list} onInspect={openFinding} />

        <Analytics inCategory={inCategory} inView={inView} filters={filters} scanId={scanId} showMatches={showMatches} />
      </div>
      <p className="footnote">{report.disclaimer}</p>
    </section>
  );
}

const Analytics = memo(function Analytics({ inCategory, inView, filters, scanId, showMatches }: {
  inCategory: Finding[];
  inView: Finding[];
  filters: Filters;
  scanId: string;
  showMatches: (patch: Partial<Filters>) => void;
}) {
  return (
    <div className="audit-charts" aria-label="Scan analytics">
      <AnalyticsCard className="audit-confidence-card">
        <Breakdown findings={inCategory} selected={filters.severities}
          onToggle={(s) => showMatches({ severities: filters.severities.includes(s)
            ? [] : [s] })} />
      </AnalyticsCard>
      <AnalyticsCard className="audit-provision-card">
        <ProvisionChart findings={inCategory} selected={filters.provision} onSelect={(provision) => showMatches({ provision })} />
      </AnalyticsCard>
      <ScanInsights scanId={scanId} findings={inView} />
    </div>
  );
});

function ExpiryNote({ scanId }: { scanId: string }) {
  const at = expiryOf(scanId);
  const time = at ? new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <small className="expiry">
      {import.meta.env.VITE_STATELESS ? "This scan expires" : "This scan is deleted from the server"} {time ? `at ${time}` : "30 minutes after it was created"}, or when you reload or leave.
    </small>
  );
}

/** Each column splits one severity by confidence and toggles its filter. */
function Breakdown({ findings, selected, onToggle }: { findings: Finding[]; selected: Severity[]; onToggle: (s: Severity) => void }) {
  const rows = SEVERITIES.map((s) => ({
    severity: s,
    high: findings.filter((f) => f.severity === s && f.confidence === "high").length,
    review: findings.filter((f) => f.severity === s && f.confidence !== "high").length,
  }));
  const max = Math.max(1, ...rows.map(r => r.high + r.review));
  return (
    <div className="audit-breakdown">
      <div className="audit-chart-heading">
        <h2>Finding breakdown</h2>
        <div className="audit-chart-legend">
          <span><i />High confidence</span>
          <span><i />Needs confirmation</span>
        </div>
      </div>
      <div className="audit-columns" role="group" aria-label="Filter by severity">
        {rows.map((r, index) => (
          <button
            key={r.severity}
            type="button"
            className={`audit-column sev-${r.severity}`}
            title={`${r.high} high confidence · ${r.review} need confirmation`}
            aria-pressed={selected.includes(r.severity)}
            aria-label={`${SEVERITY_LABEL[r.severity]}: ${r.high + r.review} findings, ${r.high} high confidence, ${r.review} to confirm`}
            onClick={() => onToggle(r.severity)}
          >
            <span className="audit-bar-slot" aria-hidden="true">
              <span className="audit-bar" style={{ height: `${((r.high + r.review) / max) * 88}%` }}>
                <b><CountUp value={r.high + r.review} delay={.16 + index * .07} /></b>
                <span className="audit-bar-fill" style={{ transitionDelay: `${120 + index * 70}ms` }}>
                  {r.high > 0 && <i className="audit-confirmed" style={{ flexGrow: r.high }} />}
                  {r.review > 0 && <i className="audit-unconfirmed" style={{ flexGrow: r.review }} />}
                </span>
              </span>
            </span>
            <span className="audit-axis-label"><i />{SEVERITY_LABEL[r.severity]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ScanInsights({ scanId, findings }: { scanId: string; findings: Finding[] }) {
  const { report } = useScan();
  const { statusOf } = useReviews();
  const coverage = report.coverage;
  const checked = coverage?.rules_checked.length ?? 0;
  const total = checked + (coverage?.rules_not_checked.length ?? 0);
  const pii = countBy(findings, (f) => f.pii);
  const files = new Set(findings.filter((f) => f.pii.length && f.file).map((f) => f.file)).size;
  const toConfirm = findings.filter((f) => f.confidence !== "high").length;
  const resolved = findings.filter((f) => statusOf(f.id) === STATUSES[3]).length;

  return (
    <>
      <AnalyticsCard className="audit-coverage-card">
        <h2><ShieldCheck /> Scan coverage</h2>
        <div className="audit-coverage-stat">
          <AnalyticsDial value={checked} total={total} label="Rules checked automatically" />
          <AnalyticsDial value={findings.length - toConfirm} total={findings.length} label="High confidence" delay={.22} />
        </div>
        <div className="chips">
          {Object.entries(coverage?.files_by_kind ?? {})
            .sort((a, b) => b[1] - a[1])
            .map(([kind, n]) => (
              <span key={kind}>
                {KIND_LABEL[kind] ?? kind} <b className="tabular">{n}</b>
              </span>
            ))}
        </div>
        <small>No finding for a checked rule means its detector saw no sign of the problem, not that the code is compliant.</small>
      </AnalyticsCard>
      <AnalyticsCard className="audit-personal-card">
        <h2><Fingerprint /> Personal data exposed</h2>
        <strong className="audit-stat-number tabular"><CountUp value={pii.length} /></strong>
        <p>
          kinds of personal data in {files} file{files === 1 ? "" : "s"}
        </p>
        {pii.length ? (
          <div className="chips">
            {pii.map(([label, n]) => (
              <span key={label}>
                {piiLabel(label)} <b className="tabular">{n}</b>
              </span>
            ))}
          </div>
        ) : (
          <small>No finding in view names a personal-data field.</small>
        )}
      </AnalyticsCard>
      <AnalyticsCard className="audit-review-card">
        <h2><ListChecks /> Review queue</h2>
        <strong className="audit-stat-number tabular"><CountUp value={toConfirm} /></strong>
        <p>findings to confirm against the project (medium or low confidence)</p>
        <div className="track">
          <i style={{ width: `${findings.length ? (resolved / findings.length) * 100 : 0}%` }} />
        </div>
        <small className="tabular">
          <strong className="audit-resolved-count">{resolved} of {findings.length}</strong>{" "}
          marked resolved (cleared when you reload or leave)
        </small>
        <Link className="audit-board-link" to={`${scanBase(scanId)}/findings`}>
          Open the review board <ArrowRight aria-hidden="true" />
        </Link>
      </AnalyticsCard>
    </>
  );
}
