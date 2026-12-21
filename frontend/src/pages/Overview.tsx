// Both report routes share this workspace. The URL keeps filters, presentation and selection.
import { ArrowRight, ArrowUpRight, Columns3, FileChartColumn } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useMemo, useRef } from "react";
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
import { FindingMap } from "./overview/FindingMap";
import { FindingInspector } from "./overview/FindingInspector";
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

export function Overview() {
  const { scanId, report } = useScan();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const reduced = useReducedMotion();
  const list = params.get("view") === "list";
  const filters = useMemo(() => readFilters(params), [params]);
  const filterKey = writeFilters(filters).toString();
  const inCategory = useMemo(() => filters.category
    ? report.findings.filter((f) => f.category === filters.category)
    : report.findings, [report, filters.category]);
  const inView = useMemo(() => applyFilters(report.findings, filters), [report, filters]);
  const id = params.get("finding");
  const index = id ? inView.findIndex(f => f.id === id) : -1;
  const current = inView[index];
  const previous = useRef<{ y: number; focus: Element | null } | null>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);

  function update(next: Filters, asList = list) {
    const query = writeFilters(next);
    if (asList) query.set("view", "list");
    setParams(query, { replace: true });
  }

  function inspect(f: Finding) {
    if (!current) previous.current = { y: window.scrollY, focus: document.activeElement };
    const query = new URLSearchParams(params);
    query.set("finding", f.id);
    setParams(query, { replace: !!current, state: { fromOverview: !current || location.state?.fromOverview } });
  }

  function close() {
    if (location.state?.fromOverview) navigate(-1);
    else update(filters);
  }

  useLayoutEffect(() => {
    if (current) {
      inspector.current?.focus({ preventScroll: true });
      const top = inspector.current?.getBoundingClientRect().top ?? 0;
      if (top < 90 || top > window.innerHeight * .45) {
        inspector.current?.scrollIntoView({ block: "start" });
      }
    } else if (previous.current) {
      const { y, focus } = previous.current;
      previous.current = null;
      if (focus instanceof HTMLElement || focus instanceof SVGElement) focus.focus({ preventScroll: true });
      window.scrollTo(0, y);
    }
  }, [current]);

  function showMatches(patch: Partial<Filters>, asList = list) {
    update({ ...filters, ...patch }, asList);
    controls.current?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  }

  return (
    <section className="page audit-overview">
      <Heading
        eyebrow="Audit overview"
        title={report.target}
        sub={<>
          {formatDate(report.generated_at)} · {report.files_scanned.toLocaleString()} files · rules v{report.rules_version}
          {!isSample(scanId) && <ExpiryNote scanId={scanId} />}
        </>}
      >
        <div className="audit-links">
          <Link to={`${scanBase(scanId)}/findings`}><Columns3 /> Review board</Link>
          <Link to={`${scanBase(scanId)}/report`}><FileChartColumn /> Report and exports <ArrowUpRight /></Link>
        </div>
      </Heading>

      {current && (
        <div className="audit-inspector" tabIndex={-1} ref={inspector} onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) close();
        }}>
          <FindingInspector findings={inView} index={index} list={list} onChange={inspect} onClose={close} />
        </div>
      )}

      {/* Keep the map camera, accordion, page and focused row intact during inspection. */}
      <div hidden={!!current} ref={controls} className="audit-explorer">
        <FindingFilters findings={report.findings} filters={filters} list={list} onChange={update} />
        {!list && (
          <FindingMap key={filterKey} findings={inView} onInspect={inspect}
            onList={(rule) => showMatches({ rule }, true)} />
        )}
        <FindingsTable key={`${filterKey}:${list}`} findings={inView} total={report.summary.total}
          list={list} onInspect={inspect} />

        <div className="audit-charts">
          <section>
            <h2 className="type-pixel">Finding breakdown</h2>
            <Breakdown findings={inCategory} selected={filters.severities}
              onToggle={(s) => showMatches({ severities: filters.severities.includes(s)
                ? filters.severities.filter((x) => x !== s) : [...filters.severities, s] })} />
          </section>
          <section>
            <ProvisionChart findings={inCategory} selected={filters.provision} onSelect={(provision) => showMatches({ provision })} />
          </section>
        </div>
        <ScanInsights scanId={scanId} findings={inView} />
      </div>
      {!current && <p className="footnote">{report.disclaimer}</p>}
    </section>
  );
}

function ExpiryNote({ scanId }: { scanId: string }) {
  const at = expiryOf(scanId);
  const time = at ? new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <small className="expiry">
      This scan is deleted from the server {time ? `at ${time}` : "30 minutes after it was created"}, or when you reload or leave.
    </small>
  );
}

/** Severity rows split by detection confidence: confirmed (high) right, to confirm left.
 *  Each row is a severity filter for the table. */
function Breakdown({ findings, selected, onToggle }: { findings: Finding[]; selected: Severity[]; onToggle: (s: Severity) => void }) {
  const rows = SEVERITIES.map((s) => ({
    severity: s,
    high: findings.filter((f) => f.severity === s && f.confidence === "high").length,
    review: findings.filter((f) => f.severity === s && f.confidence !== "high").length,
  }));
  const max = Math.max(1, ...rows.flatMap((r) => [r.high, r.review]));
  return (
    <div className="breakdown">
      <div className="legend" aria-hidden="true">
        <span className="tocheck">
          <i />
          Needs confirmation (medium or low confidence)
        </span>
        <span className="sure">
          <i />
          High confidence
        </span>
      </div>
      <div role="group" aria-label="Filter by severity">
        {rows.map((r) => (
          <button
            key={r.severity}
            type="button"
            className={`compare sev-${r.severity}`}
            aria-pressed={selected.includes(r.severity)}
            aria-label={`${SEVERITY_LABEL[r.severity]}: ${r.high + r.review} findings, ${r.high} high confidence, ${r.review} to confirm`}
            onClick={() => onToggle(r.severity)}
          >
            <span className="sevname">
              <i aria-hidden="true" />
              {SEVERITY_LABEL[r.severity]}
            </span>
            <span className="halves" aria-hidden="true">
              <span>
                <b className="tabular">{r.review}</b>
                <i style={{ width: `${(r.review / max) * 72}%` }} />
              </span>
              <span>
                <i style={{ width: `${(r.high / max) * 72}%` }} />
                <b className="tabular">{r.high}</b>
              </span>
            </span>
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
    <div className="audit-insights">
      <section>
        <h2 className="type-pixel">Scan coverage</h2>
        <strong className="tabular">
          {checked}
          <span>/{total}</span>
        </strong>
        <p>rules checked automatically</p>
        <div className="track">
          <i style={{ transform: `scaleX(${total ? checked / total : 0})` }} />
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
      </section>
      <section>
        <h2 className="type-pixel">Personal data exposed</h2>
        <strong className="tabular">{pii.length}</strong>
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
      </section>
      <section>
        <h2 className="type-pixel">Review queue</h2>
        <strong className="tabular">{toConfirm}</strong>
        <p>findings to confirm against the project (medium or low confidence)</p>
        <div className="track">
          <i style={{ transform: `scaleX(${findings.length ? resolved / findings.length : 0})` }} />
        </div>
        <small className="tabular">
          {resolved} of {findings.length} marked resolved (cleared when you reload or leave)
        </small>
        <Link className="audit-board-link" to={`${scanBase(scanId)}/findings`}>
          Open the review board <ArrowRight aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
