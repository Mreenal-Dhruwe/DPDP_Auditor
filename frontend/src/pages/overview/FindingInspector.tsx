import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, CodeXml, FileCode2 } from "lucide-react";
import { Link } from "react-router";
import { CodeViewer } from "../../components/CodeViewer";
import { ExportButtons } from "../../components/ExportButtons";
import { LawCard } from "../../components/LawCard";
import { ReviewSelect } from "../../components/ReviewSelect";
import { ConfidenceMeter, SeverityBadge } from "../../components/ui";
import { describeLocation, piiLabel } from "../../lib/findings";
import type { Finding } from "../../types/contract";
import { useScan } from "../ScanLayout";

export function FindingInspector({ findings, index, list, onChange, onClose }: {
  findings: Finding[];
  index: number;
  list: boolean;
  onChange: (finding: Finding) => void;
  onClose: () => void;
}) {
  const { scanId, report } = useScan();
  const f = findings[index];
  return <>
    <div className="between audit-detail-tools">
      <button onClick={onClose}><ArrowLeft /> Back to {list ? "list" : "map"}</button>
      <div className="audit-pager tabular">
        <button className="icon-btn" aria-label="Previous finding" disabled={!index} onClick={() => onChange(findings[index - 1])}><ChevronLeft /></button>
        {index + 1} of {findings.length}
        <button className="icon-btn" aria-label="Next finding" disabled={index === findings.length - 1} onClick={() => onChange(findings[index + 1])}><ChevronRight /></button>
      </div>
    </div>
    <article key={f.id} className="audit-detail" aria-labelledby="audit-detail-title">
      <div className="audit-properties">
        <div>
          <Link className="mono" to={`/rules?q=${f.rule_id}#${f.rule_id}`}>{f.rule_id}<ArrowUpRight size={15} /></Link>
          <span>{f.category}</span>
        </div>
        <h2 id="audit-detail-title" aria-live="polite">{f.title}</h2>
        <p className="mono"><FileCode2 size={16} /> {describeLocation(f)}</p>
        <dl>
          <div><dt>Severity</dt><dd><SeverityBadge severity={f.severity} /></dd></div>
          <div><dt>Confidence</dt><dd><ConfidenceMeter confidence={f.confidence} /></dd></div>
          <div><dt>Review status</dt><dd><ReviewSelect id={f.id} title={f.title} compact /></dd></div>
        </dl>
        <small>Review status clears when you reload or leave.</small>
        <p>{f.severity_reason}</p>
        {f.pii.length > 0 && <div className="chips">{f.pii.map(p => <span key={p}>{piiLabel(p)}</span>)}</div>}
      </div>
      <section className="audit-evidence">
        <div className="between">
          <h2 className="type-pixel"><CodeXml /> Evidence</h2><span className="chip">{f.scope} scope</span>
        </div>
        <CodeViewer finding={f} />
        {f.context && f.line !== null && <>
          <h3>What the detector saw</h3><p className="evidence mono">{f.evidence}</p>
        </>}
        <small className="note">Secrets and personal data are masked in the saved evidence.</small>
        <h3><CircleCheck size={16} /> Recommended fix</h3>
        <p>{f.fix}</p>
      </section>
    </article>
    <div className="audit-detail-extra">
      <LawCard law={f.law} penalty={f.penalty} disclaimer={report.disclaimer} />
      <section className="panel">
        <h2 className="type-pixel">Export the report</h2>
        <p className="note">Includes all {report.summary.total} findings in this report.</p>
        <ExportButtons scanId={scanId} target={report.target} />
      </section>
    </div>
  </>;
}
