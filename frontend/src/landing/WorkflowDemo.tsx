import { Check, ChevronDown, Circle, CircleDashed, Download, FileArchive, GitBranch, MousePointer2 } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { EXPORT_FORMATS } from "../api";
import { ConfidenceMeter, SeverityBadge } from "../components/ui";

const sequences = [[1, 0], [1, 2, 3, 0], [1, 0], [0, 1], [1, 0], [0, 1, 2, 3]];
const phases = [
  ["Running the checks", 50], ["Checking DPDP rules", 68], ["Scan complete", 100], ["Parsing source", 35],
] as const;

function Controls({ step, value, select }: { step: number; value: number; select: (value: number) => void }) {
  const [repo, setRepo] = useState("github.com/org/app");
  switch (step) {
    case 0:
      return <>
        <div className="tabs">{[FileArchive, GitBranch].map((Icon, i) =>
          <button type="button" key={i} data-choice={i} aria-pressed={value === i} onClick={() => select(i)}>
            <Icon />{i ? "Git URL" : "ZIP archive"}
          </button>)}</div>
        <div className="demo-status">{value === 1
          ? <input aria-label="Preview repository URL" value={repo} onChange={e => setRepo(e.target.value)} spellCheck={false} />
          : "Ready for a ZIP archive"}</div>
      </>;
    case 1: {
      const [label, percent] = phases[value];
      return <button type="button" className="demo-phase" aria-label={`${label}, ${percent}%. Advance scan preview`} onClick={() => select((value + 1) % phases.length)}>
        <span className="between">
          <strong className="type-pixel">{label}</strong>
          <b className="tabular metric-accent" data-tone={percent === 100 ? "complete" : undefined}>{percent}%</b>
        </span>
        <span className="track progress"><i style={{ transform: `scaleX(${percent / 100})` }} /></span>
      </button>;
    }
    case 2:
      return <><span className="fieldlabel">Finding breakdown</span>
        {(["critical", "high"] as const).map((severity, i) =>
          <button type="button" className={`compare sev-${severity}`} key={severity} data-choice={i} aria-pressed={value === i}
            onPointerEnter={e => { if (e.pointerType === "mouse") select(i); }} onClick={() => select(i)}>
            <SeverityBadge severity={severity} /><span className="halves" style={{ scale: value === i ? "1" : ".9 1" }}>
              <span><b>{i}</b><i style={{ width: i ? "10%" : 0 }} /></span>
              <span><i style={{ width: i ? "72%" : "31%" }} /><b>{i ? 7 : 3}</b></span>
            </span>
          </button>)}
        <div className="demo-status">
          {value === 0
            ? <span className="metric-accent" data-tone="critical">3 critical findings</span>
            : "8 high findings"}
        </div>
      </>;
    case 3:
      return <div className="workflow-columns">{[Circle, CircleDashed].map((Icon, i) =>
        <button type="button" key={i} className={`column col${i} demo-lane`} data-choice={i}
          aria-label={`Move high finding to ${i ? "Triaged" : "Open"}`} aria-pressed={value === i} onClick={() => select(i)}>
          <span className="cardtop"><Icon size={16} /><span className="type-pixel">{i ? "Triaged" : "Open"}</span></span>
          <span className="stack">{!i && <SeverityBadge severity="critical" />}{value === i && <SeverityBadge severity="high" />}</span>
        </button>)}</div>;
    case 4:
      return <><div className="cardtop"><SeverityBadge severity="high" /><ConfidenceMeter confidence="high" /></div>
        <button type="button" className="code demo-code" aria-expanded={!!value} aria-label="Show provision mapping for the flagged line" onClick={() => select(1 - value)}>
          <span className="flagged"><span>12</span><code>api_key = "[MASKED]"</code></span>
        </button>
        <div className="demo-status">{value ? "DPDP Act §8(5) · Rule 6(1)(b)" : "View provision mapping"}</div>
      </>;
    default:
      return <><div className="exportgrid">{EXPORT_FORMATS.map((format, i) =>
        <button type="button" className="btn secondary small" key={format} data-choice={i} onClick={() => select(i)}>
          {value === i ? <Check /> : <Download />}{format.toUpperCase()}
        </button>)}</div>
        <div className="demo-status">{value < 0 ? "Choose a report format" : `✓ report.${EXPORT_FORMATS[value]} ready`}</div>
      </>;
  }
}

type WorkflowDemoProps = {
  step: number;
  title: string;
  detail: string;
  overview: string;
  points: string[];
  paused: boolean;
};

export default function WorkflowDemo({ step, title, detail, overview, points, paused }: WorkflowDemoProps) {
  const card = useRef<HTMLElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const next = useRef(0);
  const [value, setValue] = useState(step === 5 ? -1 : step === 3 ? 1 : 0);
  const [visible, setVisible] = useState(false);
  const [isHovered, setHovered] = useState(false);
  const [isPinned, setPinned] = useState(false);
  const [suppressHoverUntilLeave, setSuppressHoverUntilLeave] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const playing = visible && !paused && !isHovered && !focused && !touching;
  const expanded = isPinned || (isHovered && !suppressHoverUntilLeave);
  const drawerId = `workflow-drawer-${step}`;

  useEffect(() => {
    let intersecting = false;
    const sync = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; sync(); });
    observer.observe(card.current!);
    document.addEventListener("visibilitychange", sync);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", sync); clearTimeout(touchTimer.current); };
  }, []);

  useEffect(() => {
    if (!playing) return;
    let timer: ReturnType<typeof setTimeout>;
    const demoCursor = cursor.current!;
    function aim() {
      const sequence = sequences[step];
      const choice = sequence[next.current % sequence.length];
      const area = preview.current!;
      const target = area.querySelector(`[data-choice="${choice}"]`) ?? area.querySelector("button")!;
      const box = area.getBoundingClientRect();
      const dest = target.getBoundingClientRect();
      demoCursor.style.transform = `translate3d(${dest.left - box.left + dest.width * .7}px,${dest.top - box.top + dest.height * .6}px,0)`;
      demoCursor.toggleAttribute("data-aimed", true);
      timer = setTimeout(() => {
        setValue(choice);
        next.current++;
        demoCursor.firstElementChild?.animate([{ transform: "scale(.25)", opacity: .85 }, { transform: "scale(1.9)", opacity: 0 }], 420);
        timer = setTimeout(aim, 2200);
      }, 680);
    }
    timer = setTimeout(aim, 520);
    return () => { clearTimeout(timer); demoCursor.removeAttribute("data-aimed"); };
  }, [playing, step]);

  useEffect(() => {
    if (step !== 5 || value < 0) return;
    const timeout = setTimeout(() => setValue(-1), 1800);
    return () => clearTimeout(timeout);
  }, [value, step]);

  function tilt(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse" || (!e.movementX && !e.movementY)) return;
    // A card can pass under a stationary cursor during a scroll. Expand on
    // actual pointer movement so drawers don't change the page height mid-scroll.
    if (!isHovered) setHovered(true);
    if (paused || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // Use the untransformed row and compact content as the pointer reference.
    const surface = e.currentTarget;
    const row = surface.parentElement!.getBoundingClientRect();
    const detail = summary.current!;
    const compactHeight = detail.offsetTop + detail.offsetHeight;
    const x = Math.max(0, Math.min(1, (e.clientX - row.left - surface.offsetLeft) / surface.offsetWidth));
    const y = Math.max(0, Math.min(1, (e.clientY - row.top - surface.offsetTop) / compactHeight));
    const style = surface.style;
    style.setProperty("--tilt-x", `${(0.5 - y) * 7}deg`);
    style.setProperty("--tilt-y", `${(x - 0.5) * 8}deg`);
    style.setProperty("--gloss-x", `${100 * x}%`);
    style.setProperty("--gloss-y", `${100 * y}%`);
  }

  function togglePinned() {
    setPinned(!isPinned);
    setSuppressHoverUntilLeave(isPinned && isHovered);
  }

  return <article ref={card} className="workflow-card panel" aria-labelledby={`workflow-step-${step}`}
    data-visible={visible} data-mouse-hover={isHovered} onPointerMove={tilt}
    onPointerLeave={() => {
      setHovered(false);
      setSuppressHoverUntilLeave(false);
    }}
    onClick={togglePinned}
    onPointerDown={e => {
      if (e.pointerType === "mouse") return;
      clearTimeout(touchTimer.current);
      setTouching(true);
      touchTimer.current = setTimeout(() => setTouching(false), 4500);
    }}
    onFocus={e => setFocused(e.target.matches(":focus-visible, input"))}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
    <span className="liquid-rim" aria-hidden="true" />
    <div className="workflow-label">
      <span className="eyebrow">Step {step + 1}</span>
      <h3 className="type-pixel" id={`workflow-step-${step}`}>{title}</h3>
      <button type="button" className="workflow-drawer-toggle" aria-controls={drawerId}
        aria-expanded={expanded} aria-label={`${isPinned ? "Collapse" : "Pin"} ${title} details`}
        data-pinned={isPinned} title={isPinned ? "Pinned · Click to collapse" : "Click to pin"}
        onClick={e => {
          e.stopPropagation();
          togglePinned();
        }}>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
    </div>
    <div ref={preview} className="workflow-preview" onClick={e => {
      if (e.target instanceof Element && e.target.closest("button, input")) e.stopPropagation();
    }}>
      <Controls step={step} value={value} select={setValue} />
      <span className="demo-cursor" ref={cursor} aria-hidden="true"><i /><MousePointer2 size={16} /></span>
    </div>
    <div>
      <p ref={summary} className="workflow-detail">{detail}</p>
      <div className="workflow-drawer" id={drawerId} data-expanded={expanded} aria-hidden={!expanded}>
        <div className="workflow-drawer-clip">
          <div className="workflow-drawer-content">
            <p>{overview}</p>
            <ul className="chips">{points.map(point => <li key={point}>{point}</li>)}</ul>
          </div>
        </div>
      </div>
    </div>
  </article>;
}
