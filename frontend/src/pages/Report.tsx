// Report (/scans/:id/report): summary, severity distribution, mapped provisions, coverage,
// review progress and downloads. Exports are the server's (authoritative, masked); the
// review notes (cleared when you reload or leave) are offered as a separate, clearly labelled file.

import { ArrowUpRight, BookOpen, ShieldAlert, ClipboardList, Download, FileCheck2, FileCode2, FileText, Grid3X3, Layers, ListChecks, ScanLine } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ExportButtons } from "../components/ExportButtons";
import { Heading } from "../components/ui";
import { compareProvisions, countBy, describeLocation, formatDate } from "../lib/findings";
import { STATUSES, useReviews } from "../lib/reviews";
import { AnalyticsCard, CountUp } from "./overview/AnalyticsMotion";
import { DistributionPie, RuleProfile, SeverityFlow, SeverityGrid, Meter } from "./ReportCharts";
import { scanBase } from "../lib/paths";
import { isSample } from "../lib/scope";
import { useScan } from "./ScanLayout";
import "./report.css";

export function ReportPage() {
  const [showFlow, setShowFlow] = useState(false);
  const { scanId, report } = useScan();
  const { counts, all } = useReviews();
  const total = report.summary.total;
  const coverage = report.coverage;
  const provisions = Object.entries(report.summary.by_provision).sort((a, b) => compareProvisions(a[0], b[0]));
  const toVerify = report.findings.filter((f) => f.confidence === "low");

  const downloadReviews = () => {
    const findings = Object.fromEntries(
      report.findings.map((f) => [f.id, { rule_id: f.rule_id, title: f.title, status: all[f.id]?.status ?? "Open", changed_at: all[f.id]?.at || null }]),
    );
    const body = {
      note: "Review notes kept in one browser. Not part of the scanner's report; scanner fields are unchanged.",
      scan_id: scanId,
      target: report.target,
      exported_at: new Date().toISOString(),
      findings,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `dpdp-review-${report.target}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const board = scanBase(scanId) + "/findings";
  const categories = countBy(report.findings, f => f.category);
  const checked = coverage?.rules_checked.length ?? 0;
  const manual = coverage?.rules_not_checked ?? [];
  const matched = new Set(report.findings.map(f => f.rule_id)).size;
  const urgent = report.summary.by_severity.critical + report.summary.by_severity.high;

  return (
    <section className="page reportpage">
      <div className="report-content">
        <Heading eyebrow={isSample(scanId) ? "Saved sample · Report" : "Report"} title="Compliance report"
          sub={<>{report.target} &middot; {formatDate(report.generated_at)}{!isSample(scanId) && <> &middot; Scan {scanId.slice(0, 8).toUpperCase()}</>}</>}>
          <Link className="report-button" to={board}>Review board <ArrowUpRight /></Link>
        </Heading>

        <div className="report-grid">
          <AnalyticsCard className="report-box report-stat">
            <Link to={board}><span>Total findings <ArrowUpRight /></span>
              <strong><CountUp summary value={total} /></strong>
              <small>
                <span className="metric-accent" data-tone={report.files_scanned > 0 ? "complete" : undefined}>
                  {report.files_scanned.toLocaleString()}
                </span> files&nbsp;read
              </small>
            </Link>
          </AnalyticsCard>
          <AnalyticsCard className="report-box report-stat">
            <Link to={board + "?sev=critical,high"}><span>High or critical <ShieldAlert /></span>
              <strong><CountUp summary value={urgent} /></strong>
              <small>
                <span className="metric-accent" data-tone={report.summary.by_severity.critical > 0 ? "critical" : undefined}>
                  {report.summary.by_severity.critical}
                </span> critical
              </small>
            </Link>
          </AnalyticsCard>
          <AnalyticsCard className="report-box report-stat">
            <Link to={board + "?conf=low"}><span>Manual checks <ScanLine /></span>
              <strong><CountUp summary value={toVerify.length} /></strong>
              <small>Low confidence</small>
            </Link>
          </AnalyticsCard>
          <AnalyticsCard className="report-box report-funnel">
            <div className="report-top">
              <div>
                <h2>{showFlow ? "Severity thresholds" : "Findings by rule"}</h2>
                <strong className="report-number">{showFlow ? `${total} findings` : `${matched} matched rule${matched === 1 ? "" : "s"}`}</strong>
              </div>
              <div className="report-switch" role="group" aria-label="Report chart">
                <button aria-pressed={!showFlow} onClick={() => setShowFlow(false)}>By rule</button>
                <button aria-pressed={showFlow} onClick={() => setShowFlow(true)}>Severity</button>
              </div>
            </div>
            {showFlow ? <SeverityFlow report={report} board={board} /> : <RuleProfile report={report} board={board} />}
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-review">
            <h2><ListChecks />Review progress</h2>
            <div className="report-bars">
              {STATUSES.map(status => (
                <div key={status} data-status={status}>
                  <span>{status} <b>{counts[status]}</b></span>
                  <Meter value={counts[status]} total={total} />
                </div>
              ))}
            </div>
            <button className="report-button" onClick={downloadReviews}><ClipboardList />Review notes (JSON)</button>
            <small>Save your notes before you reload or leave.</small>
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-pie">
            <DistributionPie report={report} board={board} />
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-categories">
            <h2><Layers />Categories</h2>
            <div className="report-bars">
              {categories.map(([name, count]) => (
                <Link key={name} to={board + "?cat=" + encodeURIComponent(name)}>
                  <span>{name} <b>{count}</b></span>
                  <Meter value={count} total={total} />
                </Link>
              ))}
              {!categories.length && <p>No categories matched.</p>}
            </div>
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-download">
            <h2 id="report-exports"><Download />Download report</h2>
            <div className="report-files" aria-hidden="true"><FileCode2 /><FileText /><FileCheck2 /></div>
            <p>Includes masked evidence</p>
            <ExportButtons scanId={scanId} target={report.target} />
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-matrix">
            <h2><Grid3X3 />Severity by confidence</h2>
            <p>Rows show how serious a finding is. Columns show how confident the scanner is. Select a count to review those findings.</p>
            <SeverityGrid report={report} board={board} />
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-provisions">
            <h2><BookOpen />Mapped provisions</h2>
            <div className="report-bars">
              {provisions.map(([name, count]) => (
                <Link key={name} to={board + "?prov=" + encodeURIComponent(name)}>
                  <span>{name} <b>{count}</b></span>
                  <Meter value={count} total={total} />
                </Link>
              ))}
              {!provisions.length && <p>No provisions matched.</p>}
            </div>
          </AnalyticsCard>

          <AnalyticsCard className="report-box report-coverage">
            <h2><ScanLine />Coverage and manual checks</h2>
            <p>{coverage ? `${checked} of ${checked + manual.length} rules checked automatically.` : "Coverage unavailable."} Source files were read without execution.</p>
            {manual.length > 0 && <p>Rules for manual review &middot; {manual.join(", ")}</p>}
            <Link className="report-link" to="/rules">View the rule catalogue <ArrowUpRight /></Link>
            <h3>Low-confidence findings ({toVerify.length})</h3>
            <div className="report-checks">
              {toVerify.map(f => (
                <Link key={f.id} to={board + "/" + f.id}>
                  <code>{f.rule_id}</code> {f.title}
                  <small>{describeLocation(f)}</small>
                </Link>
              ))}
              {!toVerify.length && <p>No low-confidence findings.</p>}
            </div>
          </AnalyticsCard>
        </div>
        <p className="footnote">{report.disclaimer}</p>
      </div>
    </section>
  );
}
