import { Columns3, Layers, List, Network, PanelRight, Scan, SlidersHorizontal } from "lucide-react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useOverviewReducedMotion } from "./useOverviewReducedMotion";
import "./rubber-dock.css";

export type DockPanel = "severity" | "filters" | "summary" | "rules";
const sharedOptions = [
  { id: "list", label: "List", Icon: List },
  { id: "severity", label: "Severity", Icon: Layers, controls: "audit-severity-options" },
  { id: "filters", label: "Filters", Icon: SlidersHorizontal, controls: "audit-filter-panel" },
] as const;
const overviewOptions = [
  { id: "map", label: "Map", Icon: Network },
  ...sharedOptions,
  { id: "summary", label: "Scan summary", Icon: Scan, controls: "audit-summary" },
  { id: "rules", label: "Matched rules", Icon: PanelRight, controls: "audit-rules" },
] as const;

const boardOptions = [
  { id: "board", label: "Board", Icon: Columns3 },
  ...sharedOptions,
] as const;

// DesignBookmark Rubber dock. Positions are in tab widths so resizing needs no remeasurement.
const spring = (stiffness: number, damping: number) => ({ type: "spring" as const, stiffness, damping });
const lead = spring(640, 38);
const trail = spring(150, 16);
const dragLead = spring(1100, 56);
const dragTrail = spring(320, 26);
const settle = spring(600, 44);
const close = spring(420, 30);

function useRubberEdges(start: number, end: number, reduced: boolean) {
  const left = useMotionValue(start);
  const right = useMotionValue(end);

  function moveEdges(nextLeft: number, nextRight: number, direction: number, held = false) {
    if (reduced) {
      left.jump(nextLeft);
      right.jump(nextRight);
      return;
    }
    const front = held ? dragLead : lead;
    const back = held ? dragTrail : trail;
    animate(left, nextLeft, !direction ? settle : direction > 0 ? back : front);
    animate(right, nextRight, !direction ? settle : direction > 0 ? front : back);
  }

  return { left, right, moveEdges };
}

export function OverviewActionDock({ children }: { children: ReactNode }) {
  const reduced = useOverviewReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLAnchorElement | null>(null);
  const drag = useRef<{
    id: number;
    origin: HTMLAnchorElement;
    startX: number;
    lastX: number;
    direction: number;
    live: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [ready, setReady] = useState(false);
  const { left, right, moveEdges } = useRubberEdges(0, 0, reduced);
  const width = useTransform(() => Math.max(1, right.get() - left.get()));
  const scaleY = useTransform(() => {
    const anchorWidth = current.current?.offsetWidth || 1;
    return Math.max(.66, Math.min(1.1, 1 / Math.sqrt(width.get() / anchorWidth)));
  });

  function highlight(anchor: HTMLAnchorElement, immediate = false) {
    current.current = anchor;
    const start = anchor.offsetLeft;
    const end = start + anchor.offsetWidth;
    if (immediate) {
      left.jump(start);
      right.jump(end);
    } else {
      const direction = Math.sign(start + end - left.get() - right.get());
      moveEdges(start, end, direction);
    }
  }

  useLayoutEffect(() => {
    const element = track.current;
    if (!element) return;
    const resize = () => {
      const anchor = current.current ?? element.querySelector<HTMLAnchorElement>("a:last-child");
      if (anchor) highlight(anchor, true);
    };
    resize();
    setReady(true);
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    element.querySelectorAll("a").forEach(anchor => observer.observe(anchor));
    return () => observer.disconnect();
  }, [reduced]);

  function targetLink(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLAnchorElement>("a") : null;
  }

  function restore() {
    const anchor = track.current?.querySelector<HTMLAnchorElement>("a:focus-visible")
      ?? track.current?.querySelector<HTMLAnchorElement>("a:last-child");
    if (anchor) highlight(anchor);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const anchor = targetLink(event.target);
    if (anchor) {
      drag.current = {
        id: event.pointerId, origin: anchor, startX: event.clientX,
        lastX: event.clientX, direction: 0, live: false,
      };
    }
  }

  function dragHighlight(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    if (!gesture.live) {
      if (Math.abs(event.clientX - gesture.startX) <= 4) return;
      gesture.live = true;
      event.currentTarget.setPointerCapture(gesture.id);
      setDragging(true);
    }

    const [board, report] = event.currentTarget.querySelectorAll<HTMLAnchorElement>("a");
    const firstCenter = board.offsetLeft + board.offsetWidth / 2;
    const lastCenter = report.offsetLeft + report.offsetWidth / 2;
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const progress = Math.max(0, Math.min(1, (x - firstCenter) / (lastCenter - firstCenter)));
    const excess = x - (firstCenter + (lastCenter - firstCenter) * progress);
    const resistance = Math.sign(excess) * 46 * (1 - 1 / (1 + Math.abs(excess) * .55 / 46));
    const delta = event.clientX - gesture.lastX;
    gesture.lastX = event.clientX;
    if (Math.abs(delta) > .5) gesture.direction = Math.sign(delta);
    const start = board.offsetLeft + progress * (report.offsetLeft - board.offsetLeft);
    const size = board.offsetWidth + progress * (report.offsetWidth - board.offsetWidth);
    const edge = start + (reduced ? 0 : resistance);
    moveEdges(edge, edge + size, gesture.direction, true);
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    drag.current = null;
    if (!gesture.live) return;
    setDragging(false);
    suppressClick.current = true;

    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.type !== "pointerup" || event.clientY < bounds.top || event.clientY > bounds.bottom) {
      restore();
      return;
    }

    const [board, report] = event.currentTarget.querySelectorAll<HTMLAnchorElement>("a");
    const between = (board.getBoundingClientRect().right + report.getBoundingClientRect().left) / 2;
    const destination = event.clientX < between ? board : report;
    highlight(destination);
    if (destination !== gesture.origin) destination.click();
  }

  return (
    <div ref={track} className="audit-links" data-dragging={dragging || undefined}
      onPointerDown={startDrag}
      onPointerMove={dragHighlight}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
      onClickCapture={event => {
        // A dragged pointer may still emit a click after capture is released.
        if (suppressClick.current && event.detail > 0) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onPointerOver={event => {
        const anchor = targetLink(event.target);
        if (!drag.current && event.pointerType === "mouse" && anchor && anchor !== current.current) highlight(anchor);
      }}
      onPointerLeave={() => {
        if (!drag.current?.live) {
          drag.current = null;
          restore();
        }
      }}
      onFocus={event => {
        const anchor = targetLink(event.target);
        if (anchor) highlight(anchor);
      }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) restore(); }}>
      {ready && <motion.span aria-hidden="true" className="audit-action-pill" style={{ left, width, scaleY }} />}
      {children}
    </div>
  );
}

interface DockProps {
  board?: boolean;
  panel?: DockPanel;
  list: boolean;
  severity?: string;
  filterCount: number;
  setPanel: (panel?: DockPanel) => void;
  changeView: (list: boolean) => void;
  children: ReactNode;
}

export function RubberDock({ board = false, panel, list, severity, filterCount, setPanel, changeView, children }: DockProps) {
  const reduced = useOverviewReducedMotion();
  const options = board ? boardOptions : overviewOptions;
  const clamp = (n: number) => Math.max(0, Math.min(options.length - 1, n));
  const active = options.findIndex(option => option.id === (panel ?? (list ? "list" : options[0].id)));
  const open = panel === "filters" || panel === "severity";

  const tabs = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number; last: number; direction: number; live: boolean } | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  const { left, right, moveEdges } = useRubberEdges(active, active + 1, reduced);
  const nudge = useMotionValue(0);
  const offset = useTransform(() => left.get() * 100 / options.length + "%");
  const width = useTransform(() => Math.max(.45, right.get() - left.get()) * 100 / options.length + "%");
  const scaleY = useTransform(() => Math.max(.66, Math.min(1.1, 1 / Math.sqrt(Math.max(.45, right.get() - left.get())))));

  // Measure the actual wrapped controls so switching trays also springs to fit.
  useLayoutEffect(() => {
    const element = content.current!;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: MouseEvent) {
      if (event.target instanceof Node && !tabs.current?.parentElement?.contains(event.target)) {
        setPanel(undefined);
      }
    }
    document.addEventListener("click", dismiss);
    return () => document.removeEventListener("click", dismiss);
  }, [open, setPanel]);

  function move(index: number, direction: number, held = false) {
    moveEdges(index, index + 1, direction, held);
  }

  useLayoutEffect(() => {
    move(active, Math.sign(active - (left.get() + right.get() - 1) / 2));
    const icon = tabs.current?.querySelectorAll("svg")[active];
    if (!icon || reduced) return;
    const pop = animate(icon, { scale: [1, 1] }, { ...spring(520, 16), velocity: -3.2 });
    return () => pop.stop();
  }, [active, reduced]);

  function select(index: number) {
    const { id } = options[index];
    if (id === "board" || id === "map" || id === "list") {
      setPanel(undefined);
      if (list !== (id === "list")) changeView(id === "list");
    } else {
      if (list && (id === "rules" || id === "summary")) changeView(false);
      setPanel(panel === id ? undefined : id);
    }
  }

  function track(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    if (!gesture.live) {
      if (Math.abs(event.clientX - gesture.start) <= 4) return;
      gesture.live = true;
      event.currentTarget.setPointerCapture(gesture.id);
    }
    const delta = event.clientX - gesture.last;
    gesture.last = event.clientX;
    if (Math.abs(delta) > .5) gesture.direction = Math.sign(delta);
    const rect = event.currentTarget.getBoundingClientRect();
    const step = rect.width / options.length;
    const raw = (event.clientX - rect.left + nudge.get()) / step - .5;
    const over = (raw - clamp(raw)) * step;
    const give = Math.sign(over) * 46 * (1 - 1 / (1 + Math.abs(over) * .55 / 46));
    move(clamp(raw) + give / step, gesture.direction, true);
    if (!reduced) animate(nudge, give * .35, spring(300, 18));
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (gesture?.id !== event.pointerId) return;
    drag.current = null;
    if (!gesture.live) return;
    animate(nudge, 0, spring(300, 18));
    const step = event.currentTarget.clientWidth / options.length;
    const raw = (gesture.last - event.currentTarget.getBoundingClientRect().left + nudge.get()) / step - .5;
    const next = event.type === "pointercancel" ? active : clamp(Math.round(raw + gesture.direction * .18));
    if (next === active) move(active, gesture.direction);
    else select(next);
  }

  return (
    <div className="audit-dock-wrap" onKeyDown={event => {
      if (event.key === "Escape" && panel) {
        tabs.current?.querySelectorAll("button")[active].focus();
        setPanel(undefined);
      }
    }}>
      <motion.div className="audit-dock" style={{ x: nudge }}
        initial={reduced ? false : { clipPath: "inset(0 46% round 28px)" }}
        animate={{ width: panel === "filters" ? "100%" : open ? "90%" : "80%", clipPath: "inset(-20px -20px round 28px)" }}
        transition={reduced ? { duration: 0 } : {
          width: open ? spring(340, 21) : spring(420 * .72, 30 * .66),
          clipPath: spring(220, 15),
        }}>
        <div ref={tabs} role="group" aria-label={board ? "Findings options" : "Overview options"} className="audit-dock-tabs"
          style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
          onPointerDown={event => {
            if (event.isPrimary && event.button === 0) {
              drag.current = { id: event.pointerId, start: event.clientX, last: event.clientX, direction: 0, live: false };
            }
          }}
          onPointerMove={track} onPointerUp={release} onPointerCancel={release}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
            const next = clamp(buttons.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowRight" ? 1 : -1));
            buttons[next].focus();
            if (next !== active) select(next);
          }}>
          <motion.span aria-hidden="true" className="audit-dock-pill" style={{ left: offset, width, scaleY }} />
          {options.map((option, index) => {
            const { id, label, Icon } = option;
            return (
              <button key={id} id={`dock-${id}`} aria-label={label} title={label}
                {...("controls" in option ? { "aria-expanded": panel === id, "aria-controls": option.controls }
                  : { "aria-pressed": list === (id === "list") })}
                onClick={() => select(index)}>
                <Icon size={18} />
                <span>{label}</span>
                {id === "severity" && severity && <i className={`sev-${severity}`} />}
                {id === "filters" && filterCount > 0 && <b>{filterCount}</b>}
              </button>
            );
          })}
        </div>
        <motion.div className="audit-dock-body" initial={false} inert={!open}
          animate={{ height: open ? height : 0 }}
          transition={reduced ? { duration: 0 } : open ? spring(230, 21) : close}>
          <div ref={content}>{children}</div>
        </motion.div>
      </motion.div>
    </div>
  );
}
