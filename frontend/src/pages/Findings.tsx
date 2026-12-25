// Findings workspace (/scans/:id/findings): review board and list. Cards move between
// review columns by drag and drop (pointer) or the status select on every card (keyboard,
// touch, screen readers). A move changes only the review map, never a scanner field.
// Opening a card shows the finding in a right-hand evidence drawer over the board; a direct
// link to /findings/:id renders the full page instead.

import { Circle, CircleCheck, CircleDashed, CircleDot, FileCode2, GripVertical, X } from "lucide-react";
import { motion } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { ReviewSelect, useMoveWithUndo } from "../components/ReviewSelect";
import { ConfidenceMeter, Heading, SeverityBadge } from "../components/ui";
import { applyFilters, describeLocation, readFilters, writeFilters, type Filters } from "../lib/findings";
import { STATUSES, useReviews, type ReviewStatus } from "../lib/reviews";
import type { Finding } from "../types/contract";
import { FindingFilters, FindingsTable } from "../components/FindingsTable";
import type { DockPanel } from "./overview/RubberDock";
import { FindingDetailPage, FindingView } from "./FindingDetail";
import { ToastProvider } from "../lib/toast";
import { scanBase } from "../lib/paths";
import { isSample } from "../lib/scope";
import { useScan } from "./ScanLayout";
import "./overview/overview.css";
import "./findings.css";

const COLUMN_ICON = { Open: Circle, Triaged: CircleDashed, "In progress": CircleDot, Resolved: CircleCheck } as const;
const COLUMN_HINT: Record<ReviewStatus, string> = {
  Open: "Not looked at yet",
  Triaged: "Confirmed, waiting for a fix",
  "In progress": "Being fixed",
  Resolved: "Fixed or accepted",
};

/** Board / list, plus the evidence drawer when a card was opened from the board. */
export function FindingsRoute() {
  const { findingId } = useParams();
  const location = useLocation();
  const fromBoard = Boolean((location.state as { board?: unknown } | null)?.board);
  if (findingId && !fromBoard) return <FindingDetailPage />;
  return (
    <>
      <Workspace />
      {findingId && <EvidenceDrawer findingId={findingId} />}
    </>
  );
}

function Workspace() {
  const { scanId, report } = useScan();
  const { counts } = useReviews();
  const navigate = useNavigate();
  const location = useLocation();
  const [panel, setPanel] = useState<DockPanel>();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const list = params.get("view") === "list";
  const update = (next: Filters, asList = list) => {
    const p = writeFilters(next);
    if (asList) p.set("view", "list");
    setParams(p, { replace: true });
  };
  const shown = useMemo(() => applyFilters(report.findings, filters), [report, filters]);
  const inspect = (finding: Finding) => navigate({
    pathname: `${scanBase(scanId)}/findings/${finding.id}`,
    search: location.search,
  }, { state: { board: location } });
  const resolved = counts.Resolved;

  return (
    <section className="page audit-overview workspacepage">
      <Heading
        eyebrow={isSample(scanId) ? "Saved sample · Review workspace" : "Review workspace"}
        title="Findings"
        sub={
          <>
            {report.target} · {report.summary.total} findings · <span className="tabular">{resolved}</span> resolved. Review status is cleared when you reload or leave;
            the scanner's severity, confidence and legal mapping never change.
          </>
        }
      />
      <div className="audit-explorer">
        <FindingFilters board findings={report.findings} filters={filters} list={list}
          panel={panel} setPanel={setPanel} onChange={update} />
        {!list ? (
          <section className="audit-results">
            <div className="between">
              <h2 className="type-pixel">Review board</h2>
              <span aria-live="polite">Showing {shown.length} of {report.findings.length} findings</span>
            </div>
            <Board findings={shown} />
          </section>
        ) : (
          <FindingsTable key={writeFilters(filters).toString()} findings={shown} total={report.findings.length}
            list editable onInspect={inspect} />
        )}
      </div>
    </section>
  );
}

const CARD_BATCH = 16;

const Board = memo(function Board({ findings }: { findings: Finding[] }) {
  const { statusOf } = useReviews();
  const moveWithUndo = useMoveWithUndo();
  // Spread large initial mounts over frames so the dock can finish its spring.
  const [limit, setLimit] = useState(CARD_BATCH);
  useEffect(() => {
    if (limit >= findings.length) return;
    const frame = requestAnimationFrame(() => setLimit(limit + CARD_BATCH));
    return () => cancelAnimationFrame(frame);
  }, [limit, findings.length]);
  const [dragging, setDragging] = useState<Finding | null>(null);
  const [over, setOver] = useState<ReviewStatus | null>(null);
  // set synchronously at dragstart: the first dragover can arrive before React re-renders
  const dragRef = useRef<Finding | null>(null);

  const onDrag = useCallback((card: Finding | null) => {
    dragRef.current = card;
    setDragging(card);
    setOver(null);
  }, []);

  const drop = (status: ReviewStatus) => {
    const card = dragRef.current;
    if (card && statusOf(card.id) !== status) moveWithUndo(card.id, card.title, status);
    onDrag(null);
  };

  return (
    <div className={`board${dragging ? " isdragging" : ""}`}>
      {STATUSES.map((status, i) => {
        const cards = findings.filter((f) => statusOf(f.id) === status);
        const Icon = COLUMN_ICON[status];
        const target = dragging !== null && over === status && statusOf(dragging.id) !== status;
        return (
          <section
            key={status}
            className={`column col${i}${target ? " over" : ""}`}
            aria-labelledby={`col-${i}`}
            onDragEnter={(e: DragEvent) => {
              if (!dragRef.current) return;
              e.preventDefault(); // the spec makes an element a drop target when dragenter is cancelled
              setOver(status);
            }}
            onDragOver={(e: DragEvent) => {
              if (!dragRef.current) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (over !== status) setOver(status);
            }}
            onDragLeave={(e: DragEvent) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver((o) => (o === status ? null : o));
            }}
            onDrop={(e: DragEvent) => {
              e.preventDefault();
              drop(status);
            }}
          >
            <h2 id={`col-${i}`}>
              <Icon aria-hidden="true" />
              <span className="type-pixel">{status}</span>
              <motion.small key={cards.length} initial={{ scale: 1.25, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} className="tabular">
                {cards.length}
              </motion.small>
            </h2>
            <p className="colhint">{COLUMN_HINT[status]}</p>
            <div className="stack">
              {cards.slice(0, limit).map(f => (
                <BoardCard key={f.id} finding={f} dragging={dragging?.id === f.id}
                  columnSize={cards.length} onDrag={onDrag} />
              ))}
              {target && (
                <div className="insert" aria-hidden="true">
                  Move to {status}
                </div>
              )}
              {!cards.length && !target && <p className="empty">{dragging ? "Drop here" : "No findings"}</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
});

const BoardCard = memo(function BoardCard({ finding: f, dragging, columnSize, onDrag }: {
  finding: Finding;
  dragging: boolean;
  columnSize: number;
  onDrag: (finding: Finding | null) => void;
}) {
  const location = useLocation();
  return (
    <motion.article
      layout="position"
      layoutDependency={columnSize}
      layoutId={`card-${f.id}`}
      // the shared layoutId glides the card from its old column to the new one
      transition={{ type: "spring", stiffness: 520, damping: 40 }}
      className={`finding-card sev-${f.severity}${dragging ? " dragging" : ""}`}
      draggable
      onDragStartCapture={(e: DragEvent) => {
        e.dataTransfer.setData("text/plain", f.id);
        e.dataTransfer.effectAllowed = "move";
        onDrag(f);
      }}
      onDragEndCapture={() => onDrag(null)}
    >
      <div className="cardtop">
        <SeverityBadge severity={f.severity} />
        <span className="mono">{f.rule_id}</span>
        <GripVertical className="grip" aria-hidden="true" />
      </div>
      <Link className="cardtitle" draggable={false} state={{ board: location }} to={{ pathname: `${location.pathname.replace(/\/findings.*$/, "")}/findings/${f.id}`, search: location.search }}>
        {f.title}
      </Link>
      <small className="cardloc mono">
        <FileCode2 aria-hidden="true" />
        {describeLocation(f)}
      </small>
      <div className="cardbottom">
        <ConfidenceMeter confidence={f.confidence} />
        <ReviewSelect id={f.id} title={f.title} compact />
      </div>
    </motion.article>
  );
});

/** Right-hand evidence drawer (native modal dialog): Escape, the close button, a click on
 *  the backdrop or browser Back return to the board, which keeps its filters. */
function EvidenceDrawer({ findingId }: { findingId: string }) {
  const { report } = useScan();
  const navigate = useNavigate();
  const ref = useRef<HTMLDialogElement>(null);
  const finding = report.findings.find((f) => f.id === findingId);
  // Opened by a push from the board (prev / next replace it), so one step back is the board.
  const close = () => navigate(-1);

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [findingId]);

  return (
    <dialog
      ref={ref}
      className="drawer audit-overview"
      aria-label={finding ? `Finding: ${finding.title}` : "Finding"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && e.clientX < ref.current.getBoundingClientRect().left) close();
      }}
    >
      <div className="drawerbar">
        <span className="eyebrow">Finding detail</span>
        <button type="button" className="icon-btn" aria-label="Close finding detail" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </div>
      <ToastProvider>
        <div className="drawerbody">
          {finding ? <FindingView finding={finding} inDrawer /> : <p className="emptyrow">This report has no finding with id {findingId}.</p>}
        </div>
      </ToastProvider>
    </dialog>
  );
}
