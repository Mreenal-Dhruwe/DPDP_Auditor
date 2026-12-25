import { useLayoutEffect, useRef } from "react";
import { projection, type NetworkLayout } from "./network";

type Axis = { x: number; y: number; z: number };
const still = () => ({ x: 0, y: 0, z: 0 });
const length = (v: Axis) => Math.hypot(v.x, v.y, v.z);
const scaled = (v: Axis, k: number) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
function blend(v: Axis, target: Axis, weight: number) {
  v.x += (target.x - v.x) * weight;
  v.y += (target.y - v.y) * weight;
  v.z += (target.z - v.z) * weight;
}

export function useMapSpin(graph: NetworkLayout, paused: boolean, reduced: boolean, zoomed: boolean) {
  const svg = useRef<SVGSVGElement>(null);
  const motion = useRef({
    pose: new DOMMatrix(), speed: still(), drift: still(), turnAt: 0, idleAfter: 0,
    dragging: false, flickUntil: 0, draw: null as ReturnType<typeof projection> | null,
  });

  // Compose each turn in screen space. A diagonal flick still follows the pointer
  // after the user has turned the sphere upside down.
  function rotate(axis: Axis, seconds = 1) {
    const state = motion.current;
    const angle = length(axis) * seconds;
    if (angle < .001) return;
    state.pose.preMultiplySelf(new DOMMatrix().rotateAxisAngleSelf(axis.x, axis.y, axis.z, angle));
    state.draw?.(state.pose);
  }

  function startDrag() {
    motion.current.dragging = true;
    motion.current.speed = still();
  }

  function drag(dx: number, dy: number, radius: number, seconds: number) {
    const delta = { x: -dy * 78 / radius, y: dx * 78 / radius, z: 0 };
    rotate(delta);
    blend(motion.current.speed, scaled(delta, 1 / Math.max(.01, seconds)), .65);
  }

  function release(coast: boolean) {
    const state = motion.current;
    state.dragging = false;
    const now = performance.now();
    const speed = length(state.speed);
    state.speed = coast ? scaled(state.speed, 230 / Math.max(230, speed)) : still();
    state.flickUntil = 0;
    if (coast && speed > 0) {
      // A decisive swipe sets the new axis until the next random turn.
      const direction = scaled(state.speed, 1 / length(state.speed));
      state.drift = scaled(direction, 11);
      state.speed = scaled(direction, Math.max(38, length(state.speed)));
      state.turnAt = now + 12000;
      state.flickUntil = now + 1000;
      state.idleAfter = now;
    } else {
      state.idleAfter = now + 1800;
    }
  }

  function reset() {
    release(false);
    motion.current.pose = new DOMMatrix();
    motion.current.draw?.(motion.current.pose);
  }

  function holdForPointer() {
    const state = motion.current;
    state.flickUntil = 0;
    state.idleAfter = Math.max(state.idleAfter, performance.now() + 700);
    state.speed = still();
  }

  useLayoutEffect(() => {
    const state = motion.current;
    state.draw = projection(svg.current!, graph);
    reset();
    state.idleAfter = 0;
    return () => { state.draw = null; };
  }, [graph, reduced]);

  useLayoutEffect(() => {
    const element = svg.current;
    const state = motion.current;
    if (paused || reduced || !element) {
      state.speed = still();
      return;
    }
    // Keep the pixels behind a closing sheet or dialog stable during its fade.
    state.idleAfter = Math.max(state.idleAfter, performance.now() + 350);
    let frame = 0;
    let previous = 0;
    let visible = false;

    function tick(time: number) {
      const elapsed = previous ? Math.min((time - previous) / 1000, .05) : 0;
      previous = time;
      if (!state.dragging && time >= state.turnAt) {
        const axis = { x: Math.random() - .5, y: Math.random() - .5, z: (Math.random() - .5) * .58 };
        state.flickUntil = 0;
        state.drift = scaled(axis, (5 + Math.random() * 4) / (length(axis) || 1));
        state.turnAt = time + 12000;
      }
      if (!state.dragging) {
        const coasting = time < state.idleAfter || (zoomed && !state.flickUntil);
        blend(state.speed, coasting ? still() : state.drift, 1 - Math.exp(-elapsed * (coasting ? 2.7 : time < state.flickUntil ? 2.3 : 1.8)));
        rotate(state.speed, elapsed);
      }
      frame = requestAnimationFrame(tick);
    }

    function visibility() {
      cancelAnimationFrame(frame);
      previous = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      visibility();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      cancelAnimationFrame(frame);
    };
  }, [paused, reduced, graph, zoomed]);

  return { svg, drag, startDrag, release, reset, holdForPointer };
}
