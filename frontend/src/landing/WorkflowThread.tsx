import { useLayoutEffect, useRef } from "react";
import type { Junction } from "./WorkflowSpine";

const settleDistance = .05;
const signalDuration = 720;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

type Point = { x: number; y: number };
type Curve = { start: Point; first: Point; second: Point; end: Point };

function pathOf({ start, first, second, end }: Curve) {
  return `M ${start.x} ${start.y} C ${first.x} ${first.y} ${second.x} ${second.y} ${end.x} ${end.y}`;
}

function pointAt({ start, first, second, end }: Curve, t: number): Point {
  const u = 1 - t;
  const a = u ** 3;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t ** 3;
  return {
    x: a * start.x + b * first.x + c * second.x + d * end.x,
    y: a * start.y + b * first.y + c * second.y + d * end.y,
  };
}

function normalAt({ start, first, second, end }: Curve, t: number): Point {
  const u = 1 - t;
  const dx = u * u * (first.x - start.x) + 2 * u * t * (second.x - first.x) + t * t * (end.x - second.x);
  const dy = u * u * (first.y - start.y) + 2 * u * t * (second.y - first.y) + t * t * (end.y - second.y);
  const magnitude = Math.hypot(dx, dy);
  return { x: -dy * Math.sign(dx) / magnitude, y: Math.abs(dx) / magnitude };
}

function timeAtX(curve: Curve, x: number) {
  const direction = Math.sign(curve.end.x - curve.start.x);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 10; i++) {
    const t = (low + high) / 2;
    if ((x - pointAt(curve, t).x) * direction > 0) low = t;
    else high = t;
  }
  return (low + high) / 2;
}

export default function WorkflowThread({ paused }: { paused: boolean }) {
  const marker = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const node = useRef<HTMLSpanElement>(null);
  const thread = useRef<SVGPathElement>(null);
  const hit = useRef<SVGPathElement>(null);
  const knot = useRef<SVGCircleElement>(null);
  const signal = useRef<SVGCircleElement>(null);
  const hasSignaled = useRef(false);

  useLayoutEffect(() => {
    const rung = svg.current!;
    const collar = node.current!;
    const track = marker.current!;
    const row = track.parentElement!;
    const card = row.querySelector<HTMLElement>(".workflow-card")!;
    const toggle = card.querySelector<HTMLElement>(".workflow-drawer-toggle")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const canAnimate = () => !paused && !reduce.matches;
    let frame = 0;
    let lastFrame = 0;
    let cardMoving = false;
    let caught = false;
    let lastPointer: { y: number; time: number } | null = null;
    let bow = 0;
    let velocity = 0;
    let target = 0;
    let focus = .5;
    let focusTarget = .5;
    let signalStart: number | null = null;
    let rest: Curve;
    let maxBow = 28;
    let hitPath = "";
    let paintedPath = "";
    let light = -1;
    let geometryDirty = true;
    let junction: Junction = { offset: 0, slope: 0, light: 0 };

    function measure() {
      geometryDirty = false;
      const box = rung.getBoundingClientRect();
      const fromLeft = card.offsetLeft > track.offsetLeft;
      const start = { x: (fromLeft ? 0 : box.width) + junction.offset, y: 30 };
      const end = { x: fromLeft ? box.width : 0, y: box.height - 30 };
      const style = getComputedStyle(card);
      if (style.transform !== "none") {
        // Project the card's border point through the same CSS transform as its surface.
        const originX = parseFloat(style.transformOrigin);
        const edge = fromLeft ? 0 : parseFloat(style.width);
        const point = new DOMPoint(edge - originX, 0).matrixTransform(new DOMMatrixReadOnly(style.transform));
        end.x += point.x / point.w + originX - edge;
        end.y += point.y / point.w;
      }
      const span = end.x - start.x;
      const sag = Math.min(12, Math.abs(span) * .11);
      const split = Math.min(31, (box.height - 60) * .8);
      maxBow = Math.min(28, box.width * .4);
      rest = {
        start,
        first: { x: start.x + junction.slope * split, y: start.y + split },
        second: { x: end.x - span / 3, y: end.y + sag },
        end,
      };
      const restPath = pathOf(rest);
      if (hitPath !== restPath) {
        hitPath = restPath;
        hit.current!.setAttribute("d", restPath);
        knot.current!.setAttribute("cx", String(end.x));
        knot.current!.setAttribute("cy", String(end.y));
      }
    }

    function paint(signalProgress = 1) {
      if (geometryDirty || cardMoving) measure();
      const normal = normalAt(rest, focus);
      const swing = bow * (1.3 + focus * 1.15);
      const curve = {
        ...rest,
        // The first handle stays aligned with the trunk as the branch swings.
        second: { x: rest.second.x + normal.x * swing, y: rest.second.y + normal.y * swing },
      };
      const path = bow ? pathOf(curve) : hitPath;
      if (paintedPath !== path) {
        paintedPath = path;
        thread.current!.setAttribute("d", path);
      }
      const nextLight = clamp(Math.abs(bow) / maxBow + Math.abs(velocity) / 400, 0, 1);
      if (light !== nextLight) {
        light = nextLight;
        rung.style.setProperty("--thread-light", String(nextLight));
      }

      if (signalProgress < 1) {
        const bead = pointAt(curve, signalProgress);
        signal.current!.setAttribute("cx", String(bead.x));
        signal.current!.setAttribute("cy", String(bead.y));
      }
      signal.current!.style.opacity = String(.76 * Math.min(signalProgress * 9, (1 - signalProgress) * 7, 1));
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(tick);
    }

    function tick(time: number) {
      frame = 0;
      const dt = lastFrame ? Math.min((time - lastFrame) / 1000, 1 / 60) : 1 / 60;
      velocity += ((target - bow) * 250 - velocity * 8) * dt;
      bow = clamp(bow + velocity * dt, -maxBow, maxBow);
      focus += (focusTarget - focus) * Math.min(1, dt * 20);
      const settled = Math.abs(target - bow) < settleDistance
        && Math.abs(velocity * dt) < settleDistance && Math.abs(focusTarget - focus) < .001;
      if (settled) {
        bow = target;
        velocity = 0;
        focus = focusTarget;
      }
      const signalProgress = signalStart === null ? 1 : clamp((time - signalStart) / signalDuration, 0, 1);
      if (signalProgress === 1) signalStart = null;
      paint(signalProgress);
      if (!settled || cardMoving || signalStart !== null) {
        lastFrame = time;
        schedule();
      } else {
        lastFrame = 0;
      }
    }

    function sendSignal() {
      signalStart = performance.now();
      schedule();
    }

    function pluck(direction: number, speed: number) {
      caught = false;
      target = 0;
      focusTarget = .5;
      const impulse = direction * (58 + 170 * speed);
      velocity += impulse;
      const lateral = normalAt(rest, .5).x;
      row.dispatchEvent(new CustomEvent<number>("workflow-branch-pluck", {
        bubbles: true, detail: impulse * lateral,
      }));
      sendSignal();
    }

    function alignJunction(event: Event) {
      junction = (event as CustomEvent<Junction>).detail;
      geometryDirty = true;
      const progress = signalStart === null ? 1 : clamp((performance.now() - signalStart) / signalDuration, 0, 1);
      paint(progress);
      collar.style.setProperty("--junction-offset", `${junction.offset}px`);
      collar.style.setProperty("--junction-angle", `${-Math.atan(junction.slope)}rad`);
      track.style.setProperty("--junction-light", String(junction.light));
    }

    function feelSpine(event: Event) {
      if (!canAnimate()) return;
      velocity += (event as CustomEvent<number>).detail * Math.sign(rest.end.x - rest.start.x);
      sendSignal();
    }

    function move(event: PointerEvent) {
      if (!canAnimate() || event.pointerType !== "mouse") return;
      const box = rung.getBoundingClientRect();
      const across = timeAtX(rest, event.clientX - box.left);
      const y = (event.clientY - box.top - pointAt(rest, across).y) * normalAt(rest, across).y;
      const crossed = lastPointer && Math.sign(lastPointer.y) !== Math.sign(y);
      const speed = lastPointer
        ? clamp(Math.abs(y - lastPointer.y) / Math.max(8, event.timeStamp - lastPointer.time), 0, 1.6)
        : 0;
      lastPointer = { y, time: event.timeStamp };
      if (Math.abs(y) <= 5 || crossed) caught = true;
      if (!caught) return;

      if (Math.abs(y) >= Math.min(21, box.width * .33)) {
        pluck(Math.sign(y), speed);
      } else {
        focusTarget = clamp(across, .2, .8);
        target = y;
        schedule();
      }
    }

    function leave() {
      if (caught && canAnimate()) pluck(Math.sign(lastPointer?.y || bow || 1), .15);
      caught = false;
      lastPointer = null;
    }

    function trackTransform(event: TransitionEvent) {
      if (event.target !== card || event.propertyName !== "transform") return;
      cardMoving = event.type === "transitionrun";
      geometryDirty = true;
      if (cardMoving) schedule();
      else if (!frame) paint();
    }

    function lightMilestone() {
      if (!hasSignaled.current && canAnimate() && row.hasAttribute("data-reached")) {
        hasSignaled.current = true;
        sendSignal();
      }
    }

    const state = new MutationObserver(changes => {
      if (canAnimate() && changes.some(change => change.target === toggle)) pluck(1, 0);
      else lightMilestone();
    });
    state.observe(row, { attributes: true, attributeFilter: ["data-reached"] });
    state.observe(toggle, { attributes: true, attributeFilter: ["data-pinned"] });
    const resize = new ResizeObserver(() => {
      geometryDirty = true;
      if (!frame) paint();
    });
    resize.observe(rung);
    resize.observe(card);
    rung.addEventListener("pointermove", move);
    rung.addEventListener("pointerleave", leave);
    row.addEventListener("workflow-junction", alignJunction);
    row.addEventListener("workflow-spine-pluck", feelSpine);
    const transitions = ["transitionrun", "transitionend", "transitioncancel"] as const;
    transitions.forEach(type => card.addEventListener(type, trackTransform));
    paint();
    lightMilestone();

    return () => {
      cancelAnimationFrame(frame);
      state.disconnect();
      resize.disconnect();
      rung.removeEventListener("pointermove", move);
      rung.removeEventListener("pointerleave", leave);
      row.removeEventListener("workflow-junction", alignJunction);
      row.removeEventListener("workflow-spine-pluck", feelSpine);
      transitions.forEach(type => card.removeEventListener(type, trackTransform));
    };
  }, [paused]);

  return <div className="workflow-marker" ref={marker} aria-hidden="true">
    <svg className="workflow-thread" ref={svg} focusable="false">
      <path className="workflow-thread-hit" ref={hit} fill="none" stroke="transparent" strokeWidth="50" />
      <path className="workflow-thread-cable" ref={thread} fill="none" strokeLinecap="round" />
      <circle className="workflow-thread-knot" ref={knot} r="1.5" />
      <circle className="workflow-thread-signal" ref={signal} r="1.7" opacity="0" />
    </svg>
    <span ref={node} />
  </div>;
}
