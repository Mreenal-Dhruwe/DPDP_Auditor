import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Crosshair, FileCode2, List, Minus,
  Plus, Scan, Shapes, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { RuleIcon } from "../../components/FindingsTable";
import { ConfidenceMeter, SeverityBadge } from "../../components/ui";
import { describeLocation, provisionsOf, SEVERITY_LABEL } from "../../lib/findings";
import { SEVERITIES, type Finding } from "../../types/contract";
import { useScan } from "../ScanLayout";
import { groupRules, layoutNetwork, rim, type Point, type RuleGroup } from "./network";

type PickFinding = (f: Finding) => void;
const cameraHome = { x: 0, y: 0, zoom: 1 };
const pinnedScale = .77;

export function FindingMap({ findings, onInspect, onList }: {
  findings: Finding[];
  onInspect: PickFinding;
  onList: (rule: string) => void;
}) {
  const groups = useMemo(() => groupRules(findings), [findings]);
  const [selected, setSelected] = useState<Finding>();
  const [hover, setHover] = useState<Finding>();
  const [hoverRule, setHoverRule] = useState("");
  const active = groups.find(g => g.id === selected?.rule_id);
  const rail = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  // Scroll the rail only, without moving the map out of view on small screens.
  useLayoutEffect(() => {
    const box = rail.current;
    const row = box?.querySelector<HTMLElement>("[data-expanded=true]");
    if (!box || !row) return;
    const folds = [...box.querySelectorAll<HTMLElement>(".audit-fold")];
    const fold = row.querySelector<HTMLElement>(".audit-fold")!;
    const closing = folds.slice(0, folds.indexOf(fold)).reduce((sum, el) => sum + el.offsetHeight, 0);
    const y = row.offsetTop - closing;
    const bottom = y + row.offsetHeight - fold.offsetHeight + fold.scrollHeight;
    const top = Math.min(y, Math.max(box.scrollTop, bottom - box.clientHeight));
    box.scrollTo({ top, behavior: reduced ? "instant" : "smooth" });
  }, [active, reduced]);

  function pick(f: Finding) {
    setSelected(f);
    setHover(undefined);
  }

  return (
    <div className="audit-stage" onKeyDown={e => { if (e.key === "Escape") setSelected(undefined); }}>
      <section className="audit-map" aria-label="Finding map">
        <div className="audit-overlay">
          {selected && active ? (
            <MapPreview finding={selected} group={active} onPick={pick} onInspect={onInspect} onClose={() => setSelected(undefined)} />
          ) : <MapSummary findings={findings} />}
        </div>
        {findings.length ? (
          <Network groups={groups} selected={selected} hover={hover} hoverRule={hoverRule}
            onHover={setHover} onPick={pick} />
        ) : <div className="audit-map-empty"><Scan />No findings in view</div>}
        <div className="audit-map-key">
          <span><i /> Rule</span><span><i /> Finding</span>
          <span className="audit-map-hint">{findings.length ? "Select a dot to inspect" : ""}</span>
        </div>
      </section>
      <aside className="audit-rail">
        <div className="audit-rail-head">
          <h2 className="type-pixel"><Shapes /> Matched rules</h2><span>{groups.length}</span>
        </div>
        <div className="audit-rule-scroll" ref={rail}>
          {!groups.length && <p className="emptyrow">No matching rules</p>}
          {groups.map(group => {
            const f = group.hits[0];
            const open = group === active;
            const files = new Set(group.hits.map(hit => hit.file).filter(Boolean)).size;
            return (
              <div key={group.id} className="audit-rule" data-expanded={open} data-lit={hover?.rule_id === group.id}
                onMouseMove={() => setHoverRule(group.id)} onMouseLeave={() => setHoverRule("")}>
                <button className="audit-rule-toggle" aria-expanded={open} onClick={() => setSelected(open ? undefined : f)}>
                  <span className="audit-glyph"><RuleIcon finding={f} /></span>
                  <span><small className="mono">{group.id}</small><strong>{f.title}</strong></span>
                  <b className="tabular">{group.hits.length}</b><ChevronDown />
                </button>
                <div className="audit-fold" data-open={open} inert={!open}>
                  <div>
                    <div className="audit-rule-info">
                      <div className="between">
                        <span>{files} file{files === 1 ? "" : "s"}</span>
                        <span>{group.hits.filter(hit => hit.confidence === "high").length} high confidence</span>
                      </div>
                      <div className="chips">{provisionsOf(f).map(p => <span key={p}>{p}</span>)}</div>
                      <p>{f.law.requirement}</p>
                      <div className="audit-rule-actions">
                        <button onClick={() => onList(group.id)}><List size={14} /> Show in list <ArrowRight size={14} /></button>
                        {open && selected && <button onClick={() => onInspect(selected)}>View details <ArrowRight size={14} /></button>}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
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

function MapSummary({ findings }: { findings: Finding[] }) {
  const { report } = useScan();
  const checked = report.coverage?.rules_checked.length ?? 0;
  return (
    <div className="audit-summary">
      <h2><Scan /> Scan summary</h2>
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

function MapPreview({ finding, group, onPick, onInspect, onClose }: {
  finding: Finding; group: RuleGroup; onPick: PickFinding; onInspect: PickFinding; onClose: () => void;
}) {
  const index = group.hits.indexOf(finding);
  return (
    <div className="audit-preview">
      <div className="between">
        <span className="mono">{finding.rule_id}</span>
        <button aria-label="Close preview" onClick={onClose}><X size={16} /></button>
      </div>
      <div key={finding.id} aria-live="polite">
        <h3>{finding.title}</h3>
        <div className="audit-preview-meta"><SeverityBadge severity={finding.severity} /><ConfidenceMeter confidence={finding.confidence} /></div>
        <p className="mono" title={describeLocation(finding)}>{describeLocation(finding)}</p>
      </div>
      <div className="between audit-preview-tools">
        <button onClick={() => onInspect(finding)}>View details <ArrowRight size={14} /></button>
        {group.hits.length > 1 && <span className="tabular">
          <button aria-label="Previous match" disabled={!index} onClick={() => onPick(group.hits[index - 1])}><ChevronLeft /></button>
          {index + 1}/{group.hits.length}
          <button aria-label="Next match" disabled={index === group.hits.length - 1} onClick={() => onPick(group.hits[index + 1])}><ChevronRight /></button>
        </span>}
      </div>
    </div>
  );
}

function Network({ groups, selected, hover, hoverRule, onHover, onPick }: {
  groups: RuleGroup[];
  selected?: Finding;
  hover?: Finding;
  hoverRule: string;
  onHover: (f?: Finding) => void;
  onPick: PickFinding;
}) {
  const graph = useMemo(() => layoutNetwork(groups), [groups]);
  const pin = selected && graph.hubs.find(g => g.id === selected.rule_id)?.dots.find(d => d.finding === selected);
  const focus = hover?.rule_id || hoverRule || selected?.rule_id;
  const svg = useRef<SVGSVGElement>(null);

  // Roving focus keeps keyboard traversal short even on large scans.
  const input = (finding: Finding, hub: boolean) => ({
    role: "button",
    tabIndex: !hub && finding === (selected ?? groups[0].hits[0]) ? 0 : -1,
    "aria-label": hub ? `Preview rule ${finding.rule_id}` : `${finding.rule_id}, ${finding.title}, ${describeLocation(finding)}`,
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse" && !e.buttons) onHover(finding); },
    onPointerLeave: () => onHover(),
    onClick: () => onPick(finding),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onPick(finding);
      }
      if (e.key.startsWith("Arrow") && svg.current) {
        e.preventDefault();
        const dots = [...svg.current.querySelectorAll<SVGElement>(".audit-dot")];
        const i = dots.indexOf(e.currentTarget as SVGElement);
        dots[(i + (["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : -1) + dots.length) % dots.length].focus({ preventScroll: true });
      }
    },
  });

  return (
    <MapCamera selected={selected} hover={hover} onHover={onHover}>
      <svg ref={svg} viewBox="0 0 600 500" role="group" aria-label="Rules and findings. Connections show shared files or provisions. Use arrow keys to explore and Enter to select.">
        <path className="audit-rim" d={rim} />
        <g className="audit-net" style={{ transform: `scale(${pin ? pinnedScale : 1})` }}>
          <path className="audit-links-path" d={graph.links} />
          <path className="audit-file-links" d={graph.fileLinks} />
          {graph.hubs.map(({ id, hits, hub, dots, size, label, spokes }, i) => (
            <g key={id} className="audit-cluster" data-active={id === focus} data-dim={!!focus && id !== focus}
              style={{ animationDelay: `${Math.min(i, 7) * 45}ms` }}>
              <path className="audit-spokes" d={spokes} />
              {selected?.rule_id === id && <g className="audit-signal">
                {dots.map(dot => <line key={dot.finding.id} x1={hub.x} y1={hub.y} x2={dot.x} y2={dot.y} pathLength="1" />)}
              </g>}
              <g className="audit-hub" transform={`translate(${hub.x} ${hub.y})`} {...input(hits[0], true)}>
                <circle r={size + 7} /><circle r={size + 3} /><circle r={size} />
                {label && (i < 5 || id === focus) && <text y={label} dominantBaseline="central" textAnchor="middle">{id.replace(/^DPDP-/, "")}</text>}
              </g>
              {dots.map(({ finding, x, y }) => (
                <g key={finding.id} className="audit-dot" transform={`translate(${x} ${y})`}
                  aria-pressed={selected === finding} {...input(finding, false)}>
                  <circle r={dots.length > 85 ? 5 : 9} />
                  <circle r={finding.confidence === "high" ? 3.3 : 2.6} />
                </g>
              ))}
            </g>
          ))}
        </g>
        {pin && <ProvisionFan key={pin.finding.id} dot={pin} finding={pin.finding} />}
      </svg>
    </MapCamera>
  );
}

// Camera updates during drags leave the SVG tree intact.
function MapCamera({ children, selected, hover, onHover }: {
  children: ReactNode;
  selected?: Finding;
  hover?: Finding;
  onHover: (f?: Finding) => void;
}) {
  const [camera, setCamera] = useState(cameraHome);
  const drag = useRef<Point | null>(null);
  const reduced = useReducedMotion();
  const tool = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Bring off-screen selections from the rule rail back into the viewport.
    if (selected) setCamera(cameraHome);
  }, [selected]);

  function move(e: PointerEvent<HTMLDivElement>) {
    const { clientX, clientY, currentTarget: target } = e;
    const rect = target.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    if (drag.current) {
      const { zoom } = camera;
      const bound = (amount: number, side: number) => Math.max(-side * zoom / 2, Math.min(side * zoom / 2, amount));
      setCamera({ zoom, x: bound(clientX - drag.current.x, rect.width), y: bound(clientY - drag.current.y, rect.height) });
      return;
    }
    if (tool.current) {
      tool.current.style.left = `${Math.max(4, Math.min(x + 14, rect.width - 194))}px`;
      tool.current.style.top = `${y < 80 ? y + 16 : y - 74}px`;
    }
    if (!reduced && e.pointerType === "mouse") {
      target.style.setProperty("--look-x", `${(x / rect.width - .5) * 12}px`);
      target.style.setProperty("--look-y", `${(y / rect.height - .5) * 10}px`);
    }
  }

  function zoom(by: number) {
    const level = Math.min(4, Math.max(1, camera.zoom + by));
    setCamera(level === 1 ? cameraHome : { x: camera.x * level / camera.zoom, y: camera.y * level / camera.zoom, zoom: level });
  }

  return <>
    <div className="audit-scene" data-zoomed={camera.zoom > 1} onPointerMove={move}
      onPointerLeave={e => {
        onHover();
        e.currentTarget.style.removeProperty("--look-x");
        e.currentTarget.style.removeProperty("--look-y");
      }}
      onPointerDown={e => {
        if (camera.zoom === 1 || (e.target as Element).closest("[role=button]")) return;
        drag.current = { x: e.clientX - camera.x, y: e.clientY - camera.y };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.dataset.dragging = "true";
      }}
      onLostPointerCapture={e => { drag.current = null; delete e.currentTarget.dataset.dragging; }}>
      <div className="audit-camera" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})` }}>
        {children}
      </div>
      <div ref={tool} className="audit-tooltip" hidden={!hover} aria-hidden>
        {hover && <><b>{hover.rule_id} · {SEVERITY_LABEL[hover.severity]}</b><span>{describeLocation(hover)}</span></>}
      </div>
    </div>
    <div className="audit-camera-tools">
      <button aria-label="Zoom in" disabled={camera.zoom >= 4} onClick={() => zoom(.5)}><Plus /></button>
      <button aria-label="Zoom out" disabled={camera.zoom <= 1} onClick={() => zoom(-.5)}><Minus /></button>
      <button aria-label="Reset map" onClick={() => setCamera(cameraHome)}><Crosshair /></button>
    </div>
  </>;
}

// Match the scaled network's coordinates, then fan out to the selected finding's legal references.
function ProvisionFan({ dot, finding }: { dot: Point; finding: Finding }) {
  const refs = provisionsOf(finding);
  const x = dot.x * pinnedScale, y = 250 + (dot.y - 250) * pinnedScale;
  const top = 250 - (refs.length - 1) * 19;
  return (
    <g className="audit-fan" aria-hidden>
      <text x="473" y={top - 28}>Provisions</text>
      {refs.map((ref, i) => {
        const to = top + i * 38;
        return <g key={ref}>
          <path d={`M${x} ${y} C${x + 70} ${y}, 410 ${to}, 470 ${to}`} pathLength="1" />
          <circle cx="470" cy={to} r="3.5" />
          <text x="482" y={to} dominantBaseline="central">{ref}</text>
        </g>;
      })}
    </g>
  );
}
