import { ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, CodeXml, Download, FileCode2, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { CodeViewer } from "../../components/CodeViewer";
import { ExportButtons } from "../../components/ExportButtons";
import { LawCard } from "../../components/LawCard";
import { ReviewSelect } from "../../components/ReviewSelect";
import { ConfidenceMeter, SeverityBadge } from "../../components/ui";
import { describeLocation, piiLabel } from "../../lib/findings";
import { ToastProvider } from "../../lib/toast";
import type { Finding } from "../../types/contract";
import { useScan } from "../ScanLayout";

export function FindingInspector({ findings, index, onChange, onClose }: {
  findings: Finding[];
  index: number;
  onChange: (finding: Finding) => void;
  onClose: () => void;
}) {
  const { scanId, report } = useScan();
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [lastFinding, setLastFinding] = useState<Finding>();
  const current = findings[index];
  // Preserve the content through the dialog's closing transition.
  if (current && lastFinding !== current) setLastFinding(current);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (current) {
      if (!element.open) {
        opener.current = document.activeElement;
        element.showModal();
        closeButton.current?.focus({ preventScroll: true });
      }
      viewport.current?.scrollTo(0, 0);
    } else if (element.open) {
      element.close();
      const previous = opener.current;
      if (previous instanceof HTMLElement || previous instanceof SVGElement) {
        previous.focus({ preventScroll: true });
      }
    }
  }, [current]);

  const f = current ?? lastFinding;
  return (
    <dialog ref={dialog} className="audit-inspector" aria-labelledby="audit-detail-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <ToastProvider>
        <div className="audit-dialog-frame">
          <header className="between audit-detail-tools">
            <div className="audit-pager tabular">
              <button className="icon-btn" aria-label="Previous finding" disabled={index <= 0} onClick={() => onChange(findings[index - 1])}><ChevronLeft /></button>
              {f ? Math.max(1, index + 1) : 0} of {findings.length}
              <button className="icon-btn" aria-label="Next finding" disabled={index < 0 || index === findings.length - 1} onClick={() => onChange(findings[index + 1])}><ChevronRight /></button>
            </div>
            <button ref={closeButton} className="icon-btn audit-close" aria-label="Close finding details" onClick={onClose}><X size={19} /></button>
          </header>
          <div className="audit-dialog-scroll" ref={viewport}>
            {f && <div key={f.id}>
              <article className="audit-detail" aria-labelledby="audit-detail-title">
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
                <div className="audit-scenic">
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
                </div>
              </article>
              <div className="audit-detail-extra">
                <LawCard law={f.law} penalty={f.penalty} disclaimer={report.disclaimer} />
                <section className="panel">
                  <h2 className="type-pixel"><Download aria-hidden="true" /> Export the report</h2>
                  <p className="note">Includes all {report.summary.total} findings in this report.</p>
                  <ExportButtons scanId={scanId} target={report.target} />
                </section>
              </div>
            </div>}
          </div>
        </div>
      </ToastProvider>
    </dialog>
  );
}
