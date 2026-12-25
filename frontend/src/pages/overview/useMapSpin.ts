import { useEffect, useRef } from "react";

const IDLE_INTERVAL = 12000;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function useMapSpin(paused: boolean) {
  const rotor = useRef<HTMLDivElement>(null);
  const motion = useRef({ angle: 0, velocity: 0, coast: 0, idleAfter: 0, dragging: false });

  function paint() {
    if (rotor.current) rotor.current.style.transform = `rotate(${motion.current.angle}deg)`;
  }

  function rotate(delta: number) {
    motion.current.angle = (motion.current.angle + delta) % 360;
    paint();
  }

  function startDrag() {
    motion.current.dragging = true;
    motion.current.coast = 0;
    motion.current.velocity = 0;
  }

  function release(velocity: number) {
    motion.current.dragging = false;
    motion.current.coast = clamp(velocity, -150, 150);
    motion.current.idleAfter = performance.now() + 2200;
  }

  function reset() {
    Object.assign(motion.current, { angle: 0, velocity: 0, coast: 0, idleAfter: performance.now() + 1800, dragging: false });
    paint();
  }

  function holdForPointer() {
    const state = motion.current;
    state.idleAfter = Math.max(state.idleAfter, performance.now() + 700);
  }

  useEffect(() => {
    const element = rotor.current;
    const stage = element?.closest(".audit-scene");
    if (paused || !element || !stage) return;
    let visible = false;
    let frame = 0;
    let previous = 0;
    let nextTurn = 0;
    let idleSpeed = 0;
    const state = motion.current;

    function tick(time: number) {
      frame = 0;
      const elapsed = previous ? Math.min((time - previous) / 1000, .05) : 0;
      previous = time;

      if (time >= nextTurn) {
        const direction = Math.random() < .5 ? -1 : 1;
        idleSpeed = direction * (3 + Math.random() * 4);
        nextTurn = time + IDLE_INTERVAL;
      }

      if (!state.dragging) {
        const busy = stage!.matches("[data-hovering=true], [data-panel=true], [data-holding], :has(:focus-visible)");
        state.coast *= Math.exp(-elapsed * 2.7);
        const target = time < state.idleAfter || busy ? 0 : idleSpeed;
        state.velocity += (target - state.velocity) * (1 - Math.exp(-elapsed * (target ? 4 : 14)));
        const delta = (state.coast + state.velocity) * elapsed;
        if (Math.abs(delta) > .001) {
          state.angle = (state.angle + delta) % 360;
          element!.style.transform = `rotate(${state.angle}deg)`;
        }
      }
      schedule();
    }

    function schedule() {
      if (visible && !document.hidden && !frame) frame = requestAnimationFrame(tick);
    }
    function visibility() {
      if (!visible || document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        previous = 0;
      } else schedule();
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      visibility();
    });
    observer.observe(stage);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      cancelAnimationFrame(frame);
    };
  }, [paused]);

  return { rotor, rotate, startDrag, release, reset, holdForPointer };
}

export function swipeAngle(fromX: number, fromY: number, toX: number, toY: number) {
  if (Math.min(Math.hypot(fromX, fromY), Math.hypot(toX, toY)) < 28) {
    return clamp((toX - fromX + toY - fromY) * .35, -30, 30);
  }
  const cross = fromX * toY - fromY * toX;
  const dot = fromX * toX + fromY * toY;
  return clamp(Math.atan2(cross, dot) * 180 / Math.PI, -36, 36);
}
