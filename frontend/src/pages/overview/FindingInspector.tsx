import { ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, CodeXml, Download, FileCode2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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

import alpine from "./alpine.jpg";
import evergreen from "./evergreen.jpg";
import aurora from "./aurora.jpg";
import dusk from "./evidence-landscape.jpg";

const scenes = [
  { image: alpine, tint: "#83baff" },
  { image: evergreen, tint: "#60c7ae" },
  { image: aurora, tint: "#ac92ff" },
  { image: dusk, tint: "#ee987d" },
];

function shuffleScenes() {
  const deck = [...scenes];
  for (let i = deck.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[other]] = [deck[other], deck[i]];
  }
  return deck;
}

export function FindingInspector({ findings, index, onChange, onClose }: {
  findings: Finding[];
  index: number;
  onChange: (finding: Finding) => void;
  onClose: () => void;
}) {
  const { scanId, report } = useScan();
  // Assign against the complete report so filtering never changes a finding's scene.
  const [deck] = useState(shuffleScenes);
  const backgrounds = useMemo(() => new Map(report.findings.map((item, i) =>
    [item.id, deck[i % deck.length]])), [deck, report]);
  // Prepare each photo once, outside the interaction path. Reuse the softened
  // bitmap while paging, leaving the export thumbnail at full sharpness.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  useEffect(() => {
    let disposed = false;
    const urls: string[] = [];
    async function prepare() {
      for (const { image } of deck) {
        const source = new Image();
        source.src = image;
        try { await source.decode(); } catch { continue; }
        if (disposed) return;
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = Math.round(source.height * canvas.width / source.width);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.filter = "blur(1px) brightness(.82)";
        ctx.drawImage(source, -3, -3, canvas.width + 6, canvas.height + 6);
        canvas.toBlob(blob => {
          if (disposed || !blob) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setPreviews(prev => ({ ...prev, [image]: url }));
        }, "image/jpeg", .88);
      }
    }
    void prepare();
    return () => {
      disposed = true;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [deck]);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [last, setLast] = useState<{ finding: Finding; index: number }>();
  const current = findings[index];
  // Keep the last page intact until the native dialog finishes fading out.
  if (current && current !== last?.finding) setLast({ finding: current, index });

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (current) {
      if (!element.open) {
        element.showModal();
        closeButton.current?.focus({ preventScroll: true });
      }
      viewport.current?.scrollTo(0, 0);
    } else if (element.open) {
      element.close();
    }
  }, [current]);

  const f = current ?? last?.finding;
  const scene = f && backgrounds.get(f.id);
  const page = current ? index : last?.index ?? -1;
  function dismiss() {
    if (!dialog.current?.open) return;
    // Start the transition immediately, even when history traversal is asynchronous.
    dialog.current.close();
    onClose();
  }
  return (
    <dialog ref={dialog} className="audit-inspector" aria-labelledby="audit-detail-title"
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <ToastProvider>
        <div className="audit-dialog-frame" style={scene ? {
          "--scene-preview": `url("${previews[scene.image] ?? scene.image}")`,
          "--scene-image": `url("${scene.image}")`, "--scene-tint": scene.tint,
        } as CSSProperties : undefined}>
          <header className="between audit-detail-tools">
            <div className="audit-pager tabular">
              <button className="icon-btn" aria-label="Previous finding" disabled={page <= 0} onClick={() => onChange(findings[index - 1])}><ChevronLeft /></button>
              {page + 1} of {findings.length}
              <button className="icon-btn" aria-label="Next finding" disabled={page < 0 || page === findings.length - 1} onClick={() => onChange(findings[index + 1])}><ChevronRight /></button>
            </div>
            <button ref={closeButton} className="icon-btn audit-close" aria-label="Close finding details" onClick={dismiss}><X size={19} /></button>
          </header>
          <div className="audit-dialog-scroll" ref={viewport}>
            {f && <div>
              <article className="audit-detail" aria-labelledby="audit-detail-title">
                <div className="audit-properties">
                  <div className="audit-identity">
                    <div>
                      <Link className="mono" to={`/rules?q=${f.rule_id}#${f.rule_id}`}>{f.rule_id}<ArrowUpRight size={15} /></Link>
                      <span>{f.category}</span>
                    </div>
                    <h2 id="audit-detail-title" aria-live="polite">{f.title}</h2>
                    <p className="mono"><FileCode2 size={16} /> {describeLocation(f)}</p>
                  </div>
                  <div className="audit-stats">
                    <dl>
                      <div><dt>Severity</dt><dd><SeverityBadge severity={f.severity} /></dd></div>
                      <div><dt>Confidence</dt><dd><ConfidenceMeter confidence={f.confidence} /></dd></div>
                      <div><dt>Review status</dt><dd><ReviewSelect id={f.id} title={f.title} compact /></dd></div>
                    </dl>
                    <small>Review status clears when you reload or leave.</small>
                  </div>
                  <div className="audit-reason">
                    <p>{f.severity_reason}</p>
                    {f.pii.length > 0 && <div className="chips">{f.pii.map(p => <span key={p}>{piiLabel(p)}</span>)}</div>}
                  </div>
                </div>
                <section className="audit-evidence">
                  <div className="between">
                    <h2 className="type-pixel"><CodeXml /> Evidence</h2><span className="chip">{f.scope} scope</span>
                  </div>
                  <CodeViewer key={f.id} finding={f} />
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
                <section className="panel audit-downloads">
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
