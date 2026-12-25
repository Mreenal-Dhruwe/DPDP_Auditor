import { ArrowRight, ChevronDown, Crosshair, FileCode2, List, Minus, PanelRight, Plus, Scan, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { RuleIcon } from "../../components/FindingsTable";
import { describeLocation, provisionsOf, SEVERITY_LABEL } from "../../lib/findings";
import { SEVERITIES, type Finding } from "../../types/contract";
import { useScan } from "../ScanLayout";
import { LiquidGlassSheet } from "./LiquidGlassSheet";
import { groupRules, layoutNetwork, field, type Point, type RuleGroup } from "./network";
import { swipeAngle, useMapSpin } from "./useMapSpin";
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
  const rail = useRef<HTMLDivElement>(null);

  function closePanel() {
    (panel === "rules" ? rulesTrigger : summaryTrigger).current?.focus({ preventScroll: true });
    setPanel(undefined);
  }

  useLayoutEffect(() => {
    if (panel !== "rules" || !activeRule || !rail.current) return;
    const box = rail.current;
    const row = box.querySelector<HTMLElement>("[data-expanded=true]");
    if (row && (row.offsetTop < box.scrollTop || row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)) {
      box.scrollTop = Math.max(0, row.offsetTop - 4);
    }
  }, [panel, activeRule]);

  function pick(finding: Finding) {
    setSelected(finding);
    setHover(undefined);
    onInspect(finding);
  }

  return (
    <section className="audit-map" aria-label="Finding map" onKeyDown={event => {
      if (event.key === "Escape" && panel) closePanel();
    }}>
      {findings.length ? (
        <Network groups={groups} selected={selected} hover={hover} inspecting={inspecting} panelOpen={!!panel}
          hoverRule={hoverRule || (panel === "rules" ? activeRule : "")}
          onHover={setHover} onPick={pick} onRule={rule => { setActiveRule(rule); setPanel("rules"); }} />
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
        <div className="audit-rule-scroll" ref={rail}>
          {!groups.length && <p className="emptyrow">No matching rules</p>}
          {groups.map(group => {
            const finding = group.hits[0];
            const open = group.id === activeRule;
            const files = new Set(group.hits.map(hit => hit.file).filter(Boolean)).size;
            return (
              <div key={group.id} className="audit-rule" data-expanded={open} data-lit={hover?.rule_id === group.id}
                onPointerEnter={() => setHoverRule(group.id)} onPointerLeave={() => setHoverRule("")}>
                <button className="audit-rule-toggle" aria-expanded={open} onClick={() => setActiveRule(open ? "" : group.id)}>
                  <span className="audit-glyph"><RuleIcon finding={finding} /></span>
                  <span><small className="mono">{group.id}</small><strong>{finding.title}</strong></span>
                  <b className="tabular">{group.hits.length}</b><ChevronDown />
                </button>
                <div className="audit-fold" data-open={open} inert={!open}>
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
      </LiquidGlassSheet>
      {findings.length > 0 && (
        <div className="audit-map-key">
          <span><i /> Rule</span><span><i /> Finding</span>
        </div>
      )}
    </section>
  );
}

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
  const svg = useRef<SVGSVGElement>(null);

  const activate = (finding: Finding, hub: boolean) => hub ? onRule(finding.rule_id) : onPick(finding);

  // Roving focus keeps keyboard traversal short even on large scans.
  const input = (finding: Finding, hub: boolean) => ({
    role: "button",
    tabIndex: !hub && finding === (selected ?? groups[0].hits[0]) ? 0 : -1,
    "aria-label": hub ? `Preview rule ${finding.rule_id}` : `${finding.rule_id}, ${finding.title}, ${describeLocation(finding)}`,
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse" && !e.buttons) onHover(finding); },
    onPointerLeave: () => onHover(),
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
    <MapCamera hover={hover} onHover={onHover} inspecting={inspecting} panelOpen={panelOpen}>
      <svg ref={svg} viewBox="0 0 600 600" role="group" aria-label="Rules and findings. Connections show shared files or provisions. Use arrow keys to explore and Enter to select.">
        <g className="audit-field" aria-hidden="true">
          {field.map((path, i) => <path key={i} d={path} opacity={.28 + i * .2} />)}
        </g>
        <g>
          <path className="audit-links-path" d={graph.links} />
          <path className="audit-file-links" d={graph.fileLinks} />
          {graph.hubs.map(({ id, hits, hub, dots, size, label, spokes }, i) => (
            <g key={id} className="audit-cluster" data-active={id === focus} data-dim={!!(hover || hoverRule) && id !== focus}
              style={{ animationDelay: `${Math.min(i, 7) * 34}ms` }}>
              <path className="audit-spokes" d={spokes} />
              {selected?.rule_id === id && <g className="audit-signal">
                {dots.map(dot => <line key={dot.finding.id} x1={hub.x} y1={hub.y} x2={dot.x} y2={dot.y} pathLength="1" />)}
              </g>}
              <g className="audit-hub" transform={`translate(${hub.x} ${hub.y})`} {...input(hits[0], true)}>
                <circle r={size + 7} /><circle r={size + 3} /><circle r={size} />
                {label && id === focus && <text y={label} dominantBaseline="central" textAnchor="middle">{id.replace(/^DPDP-/, "")}</text>}
              </g>
              {dots.map(({ finding, x, y }) => (
                <g key={finding.id} className="audit-dot" transform={`translate(${x} ${y})`}
                  aria-pressed={selected === finding} {...input(finding, false)}>
                  <circle r={dots.length > 85 ? 4.8 : 7.5} />
                  <circle r={finding.confidence === "high" ? 3.3 : 2.6} />
                </g>
              ))}
            </g>
          ))}
        </g>
      </svg>
    </MapCamera>
  );
}

// Camera updates during drags leave the SVG tree intact.
interface MapGesture {
  id: number;
  start: Point;
  center: Point;
  last: Point;
  time: number;
  velocity: number;
  moved: boolean;
}

function MapCamera({ children, hover, onHover, inspecting, panelOpen }: {
  children: ReactNode;
  hover?: Finding;
  onHover: (f?: Finding) => void;
  inspecting: boolean;
  panelOpen: boolean;
}) {
  const [camera, setCamera] = useState(cameraHome);
  const gesture = useRef<MapGesture | null>(null);
  const reduced = useOverviewReducedMotion();
  const spin = useMapSpin(!!reduced || inspecting || camera.zoom > 1);
  const tool = useRef<HTMLDivElement>(null);

  function move(e: PointerEvent<HTMLDivElement>) {
    const { clientX, clientY, currentTarget: target } = e;
    const rect = target.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const drag = gesture.current;
    if (drag && drag.id === e.pointerId && (drag.moved || Math.hypot(clientX - drag.start.x, clientY - drag.start.y) > 6)) {
      if (!drag.moved) {
        drag.moved = true;
        target.setPointerCapture(e.pointerId);
        target.dataset.dragging = "true";
        onHover();
        spin.startDrag();
      }
      const dx = clientX - drag.last.x, dy = clientY - drag.last.y;
      const { zoom } = camera;
      if (zoom > 1) {
        const bound = (amount: number, side: number) => Math.max(-side * zoom / 2, Math.min(side * zoom / 2, amount));
        setCamera(current => ({ zoom, x: bound(current.x + dx, rect.width), y: bound(current.y + dy, rect.height) }));
      } else if (!reduced) {
        const { x: cx, y: cy } = drag.center;
        const angle = swipeAngle(drag.last.x - cx, drag.last.y - cy, clientX - cx, clientY - cy);
        spin.rotate(angle);
        const seconds = Math.max(.01, (e.timeStamp - drag.time) / 1000);
        drag.velocity = .35 * drag.velocity + .65 * angle / seconds;
      }
      drag.last = { x: clientX, y: clientY };
      drag.time = e.timeStamp;
      return;
    }
    if (tool.current) {
      tool.current.style.left = `${Math.max(4, Math.min(x + 14, rect.width - 194))}px`;
      tool.current.style.top = `${y < 80 ? y + 16 : y - 74}px`;
    }
    if (!reduced && e.pointerType === "mouse") {
      spin.holdForPointer();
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
    gesture.current = { id: e.pointerId, start, center, last: start, time: e.timeStamp, velocity: 0, moved: false };
    e.currentTarget.dataset.holding = "true";
  }

  function finish(e: PointerEvent<HTMLDivElement>, cancelled = false) {
    const drag = gesture.current;
    if (!drag || e.pointerId !== drag.id) return;
    gesture.current = null;
    delete e.currentTarget.dataset.dragging;
    delete e.currentTarget.dataset.holding;
    if (drag.moved) spin.release(!cancelled && camera.zoom === 1 && e.timeStamp - drag.time < 150 ? drag.velocity : 0);
  }

  function zoom(by: number) {
    const level = Math.min(4, Math.max(1, camera.zoom + by));
    setCamera(level === 1 ? cameraHome : { x: camera.x * level / camera.zoom, y: camera.y * level / camera.zoom, zoom: level });
  }

  return <>
    <div className="audit-scene" data-zoomed={camera.zoom > 1} data-hovering={!!hover} data-panel={panelOpen}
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
          <div className="audit-rotor" ref={spin.rotor}>{children}</div>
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
