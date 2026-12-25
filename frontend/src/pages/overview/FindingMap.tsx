import { ArrowRight, ChevronDown, Crosshair, FileCode2, List, Minus, PanelRight, Plus, Scan, X } from "lucide-react";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { RuleIcon } from "../../components/FindingsTable";
import { describeLocation, provisionsOf, SEVERITY_LABEL } from "../../lib/findings";
import { SEVERITIES, type Finding } from "../../types/contract";
import { useScan } from "../ScanLayout";
import { LiquidGlassSheet } from "./LiquidGlassSheet";
import { groupRules, layoutNetwork, type NetworkLayout, type Point, type RuleGroup } from "./network";
import { useMapSpin } from "./useMapSpin";
import { useOverviewReducedMotion } from "./useOverviewReducedMotion";

type PickFinding = (f: Finding) => void;
const cameraHome = { x: 0, y: 0, zoom: 1 };

export function FindingMap({ findings, inspecting, onInspect, onList }: {
  findings: Finding[];
  inspecting: boolean;
  onInspect: PickFinding;
  onList: (rule: string) => void;
}) {
  const groups = useMemo(() => groupRules(findings), [findings]);
  const [selected, setSelected] = useState<Finding>();
  const [hover, setHover] = useState<Finding>();
  const [hoverRule, setHoverRule] = useState("");
  const [activeRule, setActiveRule] = useState("");
  const [panel, setPanel] = useState<"rules" | "summary">();
  const rulesTrigger = useRef<HTMLButtonElement>(null);
  const summaryTrigger = useRef<HTMLButtonElement>(null);

  function closePanel() {
    (panel === "rules" ? rulesTrigger : summaryTrigger).current?.focus({ preventScroll: true });
    setHoverRule("");
    setPanel(undefined);
  }

  const pick = useCallback((finding: Finding) => {
    setSelected(finding);
    setHover(undefined);
    onInspect(finding);
  }, [onInspect]);

  const openRule = useCallback((rule: string) => {
    setActiveRule(rule);
    setPanel("rules");
  }, []);

  return (
    <section className="audit-map" aria-label="Finding map" onKeyDown={event => {
      if (event.key === "Escape" && panel) closePanel();
    }}>
      {findings.length ? (
        <Network groups={groups} selected={selected} hover={hover} inspecting={inspecting} panelOpen={!!panel}
          hoverRule={hoverRule || (panel === "rules" ? activeRule : "")}
          onHover={setHover} onPick={pick} onRule={openRule} />
      ) : <div className="audit-map-empty"><Scan />No findings in view</div>}

      <div className="audit-map-actions">
        <button ref={summaryTrigger} aria-expanded={panel === "summary"} aria-controls="audit-summary"
          onClick={() => setPanel(panel === "summary" ? undefined : "summary")}>
          <Scan size={16} /> Scan summary
        </button>
        <button ref={rulesTrigger} aria-expanded={panel === "rules"} aria-controls="audit-rules"
          onClick={() => setPanel(panel === "rules" ? undefined : "rules")}>
          <PanelRight size={16} /> Matched rules
        </button>
      </div>

      <div className="audit-overlay" id="audit-summary" data-open={panel === "summary"} inert={panel !== "summary"}>
        <MapSummary findings={findings} onClose={closePanel} />
      </div>

      <LiquidGlassSheet open={panel === "rules"} onClose={closePanel}>
        <div className="audit-rail-head">
          <h2>Matched rules <span>{groups.length}</span></h2>
          <button className="icon-btn" onClick={closePanel} aria-label="Close matched rules"><X size={16} /></button>
        </div>
        <RuleList groups={groups} open={panel === "rules"} activeRule={activeRule} selected={selected}
          setActiveRule={setActiveRule} onHighlight={setHoverRule} onList={onList} pick={pick} />
      </LiquidGlassSheet>
      {findings.length > 0 && (
        <div className="audit-map-key">
          <span><i /> Rule</span><span><i /> Finding</span>
        </div>
      )}
    </section>
  );
}

const RuleList = memo(function RuleList({ groups, open, activeRule, selected, setActiveRule, onHighlight, onList, pick }: {
  groups: RuleGroup[];
  open: boolean;
  activeRule: string;
  selected?: Finding;
  setActiveRule: (id: string) => void;
  onHighlight: (id: string) => void;
  onList: (id: string) => void;
  pick: PickFinding;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const reduced = useOverviewReducedMotion();
  const highlight = useRef<HTMLSpanElement>(null);

  function light(row: HTMLElement, id: string) {
    const lens = highlight.current;
    if (!lens) return;
    lens.style.transform = `translateY(${row.offsetTop}px)`;
    lens.style.height = `${row.firstElementChild!.clientHeight}px`;
    lens.style.opacity = "1";
    onHighlight(id);
  }

  function clear() {
    if (highlight.current) highlight.current.style.opacity = "0";
    onHighlight("");
  }

  function reveal(smooth = false) {
    const box = rail.current;
    const row = box?.querySelector<HTMLElement>("[data-expanded=true]");
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: Math.max(0, row.offsetTop - 4), behavior: smooth && !reduced ? "smooth" : "instant" });
    }
  }

  useLayoutEffect(() => {
    if (!open) clear();
    else if (activeRule) reveal();
  }, [open, activeRule, onHighlight]);

  return (
    <div className="audit-rule-scroll" ref={rail}
      onPointerLeave={clear} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) clear(); }}>
      <span ref={highlight} className="audit-rule-highlight" aria-hidden="true" />
      {!groups.length && <p className="emptyrow">No matching rules</p>}
      {groups.map(group => {
        const finding = group.hits[0];
        const open = group.id === activeRule;
        const files = new Set(group.hits.map(hit => hit.file).filter(Boolean)).size;
        return (
          <div key={group.id} className="audit-rule" data-expanded={open}
            onPointerEnter={event => light(event.currentTarget, group.id)} onFocus={event => light(event.currentTarget, group.id)}>
            <button className="audit-rule-toggle" aria-expanded={open} onClick={() => setActiveRule(open ? "" : group.id)}>
              <span className="audit-glyph"><RuleIcon finding={finding} /></span>
              <span><small className="mono">{group.id}</small><strong>{finding.title}</strong></span>
              <b className="tabular">{group.hits.length}</b><ChevronDown />
            </button>
            <div className="audit-fold" data-open={open} inert={!open}
              onTransitionEnd={event => {
                if (!open || event.propertyName !== "grid-template-rows") return;
                reveal(true);
                const row = event.currentTarget.parentElement;
                if (row?.matches(":hover, :focus-within")) light(row, group.id);
              }}>
              <div>
                <div className="audit-rule-info">
                  <div className="between">
                    <span>{files} file{files === 1 ? "" : "s"}</span>
                    <span>{group.hits.filter(hit => hit.confidence === "high").length} high confidence</span>
                  </div>
                  <div className="chips">{provisionsOf(finding).map(p => <span key={p}>{p}</span>)}</div>
                  <p>{finding.law.requirement}</p>
                  <div className="audit-rule-actions">
                    <button onClick={() => onList(group.id)}><List size={14} /> Show in list <ArrowRight size={14} /></button>
                    <button onClick={() => pick(selected?.rule_id === group.id ? selected : finding)}>View details <ArrowRight size={14} /></button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
});

function Dial({ value, total, label }: { value: number; total: number; label: string }) {
  return <div className="audit-dial">
    <svg viewBox="0 0 92 76" aria-hidden="true">
      <path d="M17 68A37 37 0 1 1 75 68" />
      <path d="M17 68A37 37 0 1 1 75 68" pathLength={100} strokeDasharray={`${total ? value * 100 / total : 0} 100`} />
      <path d="M23 63A29 29 0 1 1 69 63" strokeDasharray="1 4" />
    </svg>
    <b className="tabular">{value}<small>/{total}</small></b>
    <span>{label}</span>
  </div>;
}

function MapSummary({ findings, onClose }: { findings: Finding[]; onClose: () => void }) {
  const { report } = useScan();
  const checked = report.coverage?.rules_checked.length ?? 0;
  return (
    <div className="audit-summary">
      <div className="between"><h2>Scan summary</h2><button className="icon-btn" onClick={onClose} aria-label="Close scan summary"><X size={16} /></button></div>
      <div className="audit-count">
        <strong className="tabular">{findings.length}</strong>
        <span>{findings.length === 1 ? "Finding" : "Findings"} in view<small>of {report.summary.total} total</small></span>
      </div>
      <div className="audit-meter">
        {SEVERITIES.map(s => (
          <i key={s} className={`sev-${s}`} style={{ flex: findings.filter(f => f.severity === s).length }} />
        ))}
      </div>
      <div className="between audit-critical">
        <span>Critical in view</span><b>{findings.filter(f => f.severity === "critical").length}</b>
      </div>
      <div className="audit-dials">
        <Dial value={findings.filter(f => f.confidence === "high").length} total={findings.length} label="High confidence" />
        <Dial value={checked} total={checked + (report.coverage?.rules_not_checked.length ?? 0)} label="Rules checked" />
      </div>
      <div className="audit-read"><FileCode2 />{report.files_scanned.toLocaleString()} files read</div>
    </div>
  );
}

function Network({ groups, selected, hover, hoverRule, inspecting, panelOpen, onHover, onPick, onRule }: {
  groups: RuleGroup[];
  selected?: Finding;
  hover?: Finding;
  hoverRule: string;
  inspecting: boolean;
  panelOpen: boolean;
  onHover: (f?: Finding) => void;
  onPick: PickFinding;
  onRule: (rule: string) => void;
}) {
  const graph = useMemo(() => layoutNetwork(groups), [groups]);
  const focus = hover?.rule_id || hoverRule || selected?.rule_id;
  const dim = !!(hover || hoverRule);
  const [camera, setCamera] = useState(cameraHome);
  const [keyboard, setKeyboard] = useState(false);
  const gesture = useRef<MapGesture | null>(null);
  const reduced = useOverviewReducedMotion();
  const scene = useRef<HTMLDivElement>(null);
  const spin = useMapSpin(graph, inspecting || panelOpen || !!hover || keyboard, reduced, camera.zoom > 1);

  // React wheel handlers are passive. Take over only inside the projected globe
  // and hand scrolling back to the page at either limit.
  useLayoutEffect(() => {
    const el = scene.current;
    if (!el || panelOpen || inspecting) return;
    function wheel(event: WheelEvent) {
      if (!el || event.ctrlKey || event.metaKey || !event.deltaY || gesture.current) return;
      const rect = el.getBoundingClientRect();
      const x = event.clientX - rect.left - rect.width / 2;
      const y = event.clientY - rect.top - rect.height / 2;
      const radius = Math.min(rect.width, rect.height) * .48;
      if (Math.hypot(x - camera.x, y - camera.y) > radius * camera.zoom) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
      const next = camera.zoom * Math.exp(-delta * .002);
      const zoom = next < 1.001 ? 1 : Math.min(4, next);
      if (zoom === camera.zoom) return;
      event.preventDefault();
      onHover();
      const ratio = zoom / camera.zoom;
      const anchor = (p: number, offset: number) => {
        const limit = radius * (zoom - 1);
        return Math.min(limit, Math.max(-limit, p + (offset - p) * ratio));
      };
      setCamera({ zoom, x: anchor(x, camera.x), y: anchor(y, camera.y) });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [camera, panelOpen, inspecting, onHover]);
  const tool = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    spin.svg.current?.querySelectorAll<SVGGElement>(".audit-cluster").forEach((el, i) => {
      const active = groups[i].id === focus;
      el.dataset.active = String(active);
      el.dataset.dim = String(!active && dim);
    });
  }, [focus, groups, dim, spin.svg]);

  // Keep the projected SVG stable on selection. Only the old and new dots change.
  useLayoutEffect(() => {
    const svg = spin.svg.current;
    if (!svg || !selected) return;
    const group = graph.hubs.findIndex(hub => hub.id === selected.rule_id);
    if (group < 0) return;
    const cluster = svg.querySelectorAll(".audit-cluster")[group];
    const dot = cluster.querySelectorAll(".audit-dot")[graph.hubs[group].hits.indexOf(selected)];
    if (!dot) return;
    const old = svg.querySelector('.audit-dot[tabindex="0"]');
    old?.setAttribute("tabindex", "-1");
    old?.setAttribute("aria-pressed", "false");
    old?.closest(".audit-cluster")?.removeAttribute("data-selected");
    cluster.setAttribute("data-selected", "true");
    dot.setAttribute("tabindex", "0");
    dot.setAttribute("aria-pressed", "true");
  }, [spin.svg, selected, graph]);

  function move(e: PointerEvent<HTMLDivElement>) {
    const { clientX, clientY, currentTarget: target } = e;
    const rect = target.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const drag = gesture.current;
    if (drag && drag.id === e.pointerId && (drag.moved || Math.hypot(clientX - drag.start.x, clientY - drag.start.y) > 3)) {
      if (!drag.moved) {
        drag.moved = true;
        target.setPointerCapture(e.pointerId);
        target.dataset.dragging = "true";
        onHover();
        spin.startDrag();
      }
      const dx = clientX - drag.last.x, dy = clientY - drag.last.y;
      const { zoom } = camera;
      if (zoom > 1 && (e.shiftKey || reduced || e.pointerType === "touch")) {
        const bound = (amount: number, side: number) => Math.max(-side * zoom / 2, Math.min(side * zoom / 2, amount));
        setCamera(current => ({ zoom, x: bound(current.x + dx, rect.width), y: bound(current.y + dy, rect.height) }));
      } else if (!reduced) {
        spin.drag(dx, dy, Math.min(rect.width, rect.height) * zoom / 2, (e.timeStamp - drag.time) / 1000);
      }
      drag.last = { x: clientX, y: clientY };
      drag.time = e.timeStamp;
      return;
    }
    if (tool.current && (hover || (e.target as Element).closest(".audit-dot, .audit-hub"))) {
      tool.current.style.transform = `translate(${Math.max(4, Math.min(x + 14, rect.width - 194))}px, ${y < 80 ? y + 16 : y - 74}px)`;
    }
    if (!reduced && e.pointerType === "mouse" && !drag) {
      target.style.setProperty("--look-x", `${(x / rect.width - .5) * 12}px`);
      target.style.setProperty("--look-y", `${(y / rect.height - .5) * 10}px`);
    }
  }

  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || (reduced && camera.zoom === 1)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    if (camera.zoom === 1 && Math.hypot(start.x - center.x, start.y - center.y) > Math.min(rect.width, rect.height) / 2 + 18) return;
    gesture.current = { id: e.pointerId, start, last: start, time: e.timeStamp, moved: false };
    spin.holdForPointer();
    e.currentTarget.dataset.holding = "true";
  }

  function finish(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    const drag = gesture.current;
    if (!drag || e.pointerId !== drag.id) return;
    gesture.current = null;
    delete e.currentTarget.dataset.dragging;
    delete e.currentTarget.dataset.holding;
    if (drag.moved) spin.release(!cancelled && !e.shiftKey && e.timeStamp - drag.time < 150);
  }

  function zoom(by: number) {
    const level = Math.min(4, Math.max(1, camera.zoom + by));
    setCamera(level === 1 ? cameraHome : { x: camera.x * level / camera.zoom, y: camera.y * level / camera.zoom, zoom: level });
  }

  return <>
    <div ref={scene} aria-description="Scroll to zoom. Drag to rotate. Shift-drag to pan when zoomed." className="audit-scene" data-zoomed={camera.zoom > 1} data-hovering={!!hover} data-panel={panelOpen}
      onFocus={e => setKeyboard(e.target.matches(":focus-visible"))} onBlur={() => setKeyboard(false)}
      onPointerMove={move} onPointerDown={down} onPointerUp={finish}
      onPointerCancel={event => finish(event, true)}
      onLostPointerCapture={event => finish(event, true)}
      onPointerLeave={e => {
        if (!gesture.current?.moved) {
          gesture.current = null;
          delete e.currentTarget.dataset.holding;
        }
        onHover();
        e.currentTarget.style.removeProperty("--look-x");
        e.currentTarget.style.removeProperty("--look-y");
      }}
      >
      <div className="audit-camera" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}>
        <div className="audit-parallax">
          <div className="audit-rotor">
            <MapNodes svg={spin.svg} graph={graph} onHover={onHover} onPick={onPick} onRule={onRule} />
          </div>
        </div>
      </div>
      <div ref={tool} className="audit-tooltip" hidden={!hover} aria-hidden>
        {hover && <><b>{hover.rule_id} · {SEVERITY_LABEL[hover.severity]}</b><span>{describeLocation(hover)}</span></>}
      </div>
    </div>
    <div className="audit-camera-tools">
      <button aria-label="Zoom in" disabled={camera.zoom >= 4} onClick={() => zoom(.5)}><Plus /></button>
      <button aria-label="Zoom out" disabled={camera.zoom <= 1} onClick={() => zoom(-.5)}><Minus /></button>
      <button aria-label="Reset map" onClick={() => { setCamera(cameraHome); spin.reset(); }}><Crosshair /></button>
    </div>
  </>;
}

interface MapGesture {
  id: number;
  start: Point;
  last: Point;
  time: number;
  moved: boolean;
}

const MapNodes = memo(function MapNodes({ svg, graph, onHover, onPick, onRule }: {
  svg: RefObject<SVGSVGElement | null>;
  graph: NetworkLayout;
  onHover: (f?: Finding) => void;
  onPick: PickFinding;
  onRule: (rule: string) => void;
}) {
  // Only real mouse motion over a target can arm a dwell. A rotating node
  // passing underneath a parked cursor must never capture the globe.
  const timer = useRef<number | undefined>(undefined);
  const lit = useRef<SVGGElement | null>(null);
  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    if (lit.current) {
      delete lit.current.dataset.dwell;
      lit.current = null;
      onHover();
    }
  }, [onHover]);

  useLayoutEffect(() => {
    const root = svg.current!;
    root.addEventListener("wheel", clear);
    return () => {
      root.removeEventListener("wheel", clear);
      window.clearTimeout(timer.current);
    };
  }, [svg, clear]);

  function dwell(event: PointerEvent<SVGGElement>, finding: Finding) {
    const node = event.currentTarget;
    if (event.pointerType !== "mouse" || event.buttons || lit.current === node) return;
    clear();
    const { clientX, clientY } = event;
    timer.current = window.setTimeout(() => {
      if (!node.contains(document.elementFromPoint(clientX, clientY))) return;
      lit.current = node;
      node.dataset.dwell = "true";
      onHover(finding);
    }, 180);
  }

  const activate = (finding: Finding, hub: boolean) => hub ? onRule(finding.rule_id) : onPick(finding);

  // Roving focus keeps keyboard traversal short even on large scans.
  const input = (finding: Finding, hub: boolean) => ({
    role: "button",
    tabIndex: !hub && finding === graph.hubs[0].hits[0] ? 0 : -1,
    "aria-label": hub ? `Preview rule ${finding.rule_id}` : `${finding.rule_id}, ${finding.title}, ${describeLocation(finding)}`,
    onPointerMove: (e: PointerEvent<SVGGElement>) => dwell(e, finding),
    onPointerDown: clear,
    onPointerLeave: clear,
    onClick: () => activate(finding, hub),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate(finding, hub);
      }
      if (["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(e.key) && svg.current) {
        e.preventDefault();
        const dots = [...svg.current.querySelectorAll<SVGElement>(".audit-dot")];
        const i = dots.indexOf(e.currentTarget as SVGElement);
        dots[(i + (["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : -1) + dots.length) % dots.length].focus({ preventScroll: true });
      }
    },
  });

  return (
    <svg ref={svg} viewBox="0 0 600 600" role="group" aria-label="Rules and findings. Connections show shared files or provisions. Use arrow keys to explore and Enter to select.">
      <g className="audit-field" aria-hidden="true">
        {[.24, .42, .65].map(alpha => <path key={alpha} opacity={alpha} />)}
      </g>
      <g>
        <path className="audit-links-path" />
        <path className="audit-file-links" />
        {graph.hubs.map(({ id, hits, dots, size }) => (
          <g key={id} className="audit-cluster">
            <path className="audit-spokes" />
            <g className="audit-hub" {...input(hits[0], true)}>
              <circle r={size + 7} /><circle r={size + 3} /><circle r={size} />
              <text y={-size - 12} dominantBaseline="central" textAnchor="middle">{id.replace(/^DPDP-/, "")}</text>
            </g>
            {dots.map(({ finding }) => (
              <g key={finding.id} className="audit-dot"
                aria-pressed={false} {...input(finding, false)}>
                <circle r={dots.length > 85 ? 4.8 : 7.5} />
                <circle r={finding.confidence === "high" ? 3.3 : 2.6} />
              </g>
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
});
