import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link, type To } from "react-router";
import "./glow-button.css";

type GlowButtonProps = {
  children: ReactNode;
  tone?: "mint" | "graphite" | "silver";
  className?: string;
  paused?: boolean;
  phase?: number;
  "data-pop"?: boolean;
} & ({ to: To; disabled?: never; type?: never } | { to?: never; disabled?: boolean; type: "button" | "submit" });

const sweepDuration = 1300;
const trailDuration = 390;
const glowRadius = 46;
type Point = { x: number; y: number };
type TrailPoint = Point & { time: number; strength: number };

export function GlowButton({
  children, tone = "mint", className = "", paused = false, phase = 900, to, disabled, type, ...props
}: GlowButtonProps) {
  const surface = useRef<HTMLCanvasElement>(null);
  const still = paused || Boolean(disabled);

  useLayoutEffect(() => {
    const light = surface.current;
    if (!light) return;
    const canvas = light;
    const button = canvas.parentElement!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const context = ctx;
    const { tint, intensity } = tone === "silver"
      ? { tint: "176 178 182", intensity: .62 }
      : { tint: "255 255 255", intensity: 1 };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0, height = 0, ratio = 0;
    let frame = 0, timer = 0;
    let visible = false;
    let pointer: Point | null = null;
    let trailAnchor: Point | null = null;
    let trail: TrailPoint[] = [];
    let sweepStart: number | null = null;
    let nextSweep = performance.now() + phase;

    function drawGlow({ x, y }: Point, strength: number) {
      const glow = context.createRadialGradient(x, y, 0, x, y, glowRadius);
      glow.addColorStop(0, `rgb(${tint} / ${strength * intensity})`);
      glow.addColorStop(.38, `rgb(${tint} / ${strength * intensity * .48})`);
      glow.addColorStop(1, `rgb(${tint} / 0)`);
      context.fillStyle = glow;
      context.fillRect(x - glowRadius, y - glowRadius, glowRadius * 2, glowRadius * 2);
    }

    function drawSweep(progress: number) {
      const slope = .42;
      const norm = 1 + slope * slope;
      const head = -28 + progress * (width + 112);
      const start = (head - 70) / norm;
      const end = (head + 20) / norm;
      const glow = context.createLinearGradient(start, height / 2 + start * slope, end, height / 2 + end * slope);
      glow.addColorStop(0, `rgb(${tint} / 0)`);
      glow.addColorStop(.42, `rgb(${tint} / ${.08 * intensity})`);
      glow.addColorStop(.78, `rgb(${tint} / ${.54 * intensity})`);
      glow.addColorStop(1, `rgb(${tint} / 0)`);
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    }

    function stop() {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      frame = timer = 0;
    }

    const active = () => !still && !reduced.matches && visible && !document.hidden;

    function requestFrame() {
      window.clearTimeout(timer);
      timer = 0;
      if (!frame && active()) frame = requestAnimationFrame(tick);
    }

    function tick(time: number) {
      frame = 0;
      if (!active()) return;
      context.clearRect(0, 0, width, height);
      if (!pointer && sweepStart === null && time >= nextSweep) sweepStart = time;
      if (sweepStart !== null) {
        const progress = (time - sweepStart) / sweepDuration;
        if (progress < 1) drawSweep(progress);
        else {
          sweepStart = null;
          nextSweep = time + 3150;
        }
      }

      trail = trail.filter(point => time - point.time < trailDuration);
      for (const point of trail) {
        const fade = (1 - Math.max(0, time - point.time) / trailDuration) ** 2;
        drawGlow(point, point.strength * fade);
      }
      if (pointer) drawGlow(pointer, .51);

      if (sweepStart !== null || trail.length) requestFrame();
      else if (!pointer) timer = window.setTimeout(requestFrame, Math.max(0, nextSweep - time));
    }

    function measure() {
      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      const nextRatio = window.devicePixelRatio || 1;
      if (width === nextWidth && height === nextHeight && ratio === nextRatio) return;
      width = nextWidth;
      height = nextHeight;
      ratio = nextRatio;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (pointer || sweepStart !== null || trail.length) requestFrame();
    }

    function sync() {
      stop();
      pointer = null;
      trailAnchor = null;
      trail = [];
      sweepStart = null;
      nextSweep = performance.now() + phase;
      context.clearRect(0, 0, width, height);
      if (active()) timer = window.setTimeout(requestFrame, phase);
    }

    function move(event: PointerEvent) {
      if (!active() || event.pointerType !== "mouse") return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const next = { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
      if (!trailAnchor) trailAnchor = next;
      else if (Math.hypot(next.x - trailAnchor.x, next.y - trailAnchor.y) >= 6) {
        trail = [...trail.slice(-7), { ...trailAnchor, time: performance.now(), strength: .15 }];
        trailAnchor = next;
      }
      pointer = next;
      sweepStart = null;
      requestFrame();
    }

    function leave() {
      if (!pointer) return;
      trail.push({ ...pointer, time: performance.now(), strength: .51 });
      pointer = null;
      trailAnchor = null;
      nextSweep = performance.now() + 900;
      requestFrame();
    }

    measure();
    const resize = new ResizeObserver(measure);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    resize.observe(button);
    intersection.observe(button);
    window.addEventListener("resize", measure);
    button.addEventListener("pointerenter", move);
    button.addEventListener("pointermove", move);
    button.addEventListener("pointerleave", leave);
    button.addEventListener("pointercancel", leave);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop();
      resize.disconnect();
      intersection.disconnect();
      window.removeEventListener("resize", measure);
      button.removeEventListener("pointerenter", move);
      button.removeEventListener("pointermove", move);
      button.removeEventListener("pointerleave", leave);
      button.removeEventListener("pointercancel", leave);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [still, tone, phase]);

  const classes = `btn ${tone === "graphite" ? "light" : tone} glow-button ${className}`;
  const content = <>
    {tone !== "graphite"
      ? <canvas className="glow-button-light" ref={surface} aria-hidden="true" />
      : <span className="glow-button-sweep" style={{ animationDelay: `${phase}ms` }} aria-hidden="true" />}
    <span className="glow-button-label">{children}</span>
  </>;
  return to !== undefined
    ? <Link to={to} className={classes} data-still={still || undefined} {...props}>{content}</Link>
    : <button type={type} disabled={disabled} className={classes} data-still={still || undefined} {...props}>{content}</button>;
}
