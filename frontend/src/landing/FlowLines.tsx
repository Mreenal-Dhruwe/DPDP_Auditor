import { useLayoutEffect, useRef } from "react";

// Continuous contours share one coordinate space from the hero to the footer.
const streams = [
  "M230 -80 C410 120 36 170 140 345 S335 502 150 658 S-42 941 113 1070 S291 1277 131 1456 S-15 1665 106 1830 S310 2045 153 2180 S-25 2410 90 2610",
  "M920 -110 C850 24 1152 110 1080 284 S886 426 1042 590 S1255 817 1090 992 S886 1156 1038 1328 S1232 1522 1098 1690 S884 1886 1046 2056 S1250 2250 1083 2428 S1030 2515 1080 2610",
  "M-80 132 C96 228 24 375 91 460 S250 612 75 790 S-68 1030 46 1170 S226 1350 68 1520 S-96 1723 70 1900 S232 2145 50 2310 S-35 2490 16 2610",
];
const cycleLength = 25;
const samplesPerPath = 400;
const trails = [7, 4, 1.6, .55];
const centerStreams = [
  "M390 0 C460 65 930 62 889 143 S238 215 369 274 S1020 333 848 395 S230 457 331 513 S977 583 876 647 S235 715 309 777 S936 863 903 920 S607 982 456 1020",
  "M766 0 C880 57 347 99 314 159 S942 235 876 299 S246 354 305 416 S961 477 906 542 S239 610 300 671 S947 742 879 799 S265 858 327 921 S676 987 804 1020",
];

type Point = { x: number; y: number };

function pointAt(points: Point[], position: number): Point {
  const index = position * samplesPerPath / 100;
  const before = Math.min(Math.floor(index), samplesPerPath - 1);
  const weight = index - before;
  const a = points[before];
  const b = points[before + 1];
  return { x: a.x + (b.x - a.x) * weight, y: a.y + (b.y - a.y) * weight };
}

function Contours({ paths }: { paths: string[] }) {
  return paths.map(d => <path key={d} d={d} vectorEffect="non-scaling-stroke" stroke="var(--faint)" opacity=".32" />);
}

export default function FlowLines({ paused }: { paused: boolean }) {
  const outer = useRef<SVGSVGElement>(null);
  const center = useRef<SVGSVGElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    const base = outer.current!;
    const middle = center.current!;
    const canvas = layer.current!;
    const landing = middle.parentElement!;
    const hero = landing.querySelector<HTMLElement>(".hero")!;
    const context = canvas.getContext("2d");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const paths = [base, middle].flatMap((svg, i) => Array.from(svg.querySelectorAll("path"), (path, j) => {
      const length = path.getTotalLength();
      const points: Point[] = Array.from({ length: samplesPerPath + 1 }, (_, step) =>
        path.getPointAtLength(length * step / samplesPerPath));
      const duration = (i ? [9.8, 13.2] : [9, 10.5, 12])[j];
      const delay = (i ? [7.4, 3.1] : [2, 6, 10])[j];
      return { points, center: i === 1, duration, delay };
    }));
    let guides: typeof paths = [];
    let frame = 0;
    let lastTime = 0;
    let scale = 1;
    let width = 0;
    let tileHeight = 0;
    let tileStep = 1;
    let tileTop = -1;
    let origin = 0;
    let centerTop = 0;
    let centerPaint: CanvasGradient | string = "white";

    function draw(time: number) {
      frame = 0;
      if (!context || reduced.matches || document.hidden) return;
      if (lastTime) elapsed.current += (time - lastTime) / 1000;
      lastTime = paused ? 0 : time;

      // Keep the canvas in page coordinates so the compositor scrolls the
      // pulses with their contours, even between animation frames.
      const visibleTop = window.scrollY - origin;
      const nextTop = Math.max(0, (Math.floor(visibleTop / tileStep) - 1) * tileStep);
      if (paused && tileTop === nextTop) return;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      if (tileTop !== nextTop) {
        tileTop = nextTop;
        canvas.style.transform = `translateY(${tileTop}px)`;
        const fade = context.createLinearGradient(0, centerTop - tileTop, 0, centerTop - tileTop + 85);
        fade.addColorStop(0, "transparent");
        fade.addColorStop(1, "white");
        centerPaint = fade;
      }
      context.clearRect(0, 0, width, tileHeight);
      context.lineWidth = .85;
      context.lineCap = "round";
      context.lineJoin = "round";

      for (const guide of guides) {
        const { points, duration, delay } = guide;
        context.strokeStyle = guide.center ? centerPaint : "white";
        const phase = ((elapsed.current + delay) % duration) / duration;
        for (let head = phase * cycleLength; head < 100 + trails[0]; head += cycleLength) {
          const start = Math.max(0, head - trails[0]);
          if (start >= 100) break;
          const end = pointAt(points, Math.min(head, 100));
          const first = pointAt(points, start);
          if (end.y < tileTop - 2 || first.y > tileTop + tileHeight + 2) continue;
          trails.forEach((tail, index) => {
            const from = Math.max(0, head - tail);
            if (from >= 100) return;
            const a = pointAt(points, from);
            context.beginPath();
            context.moveTo(a.x, a.y - tileTop);
            for (let j = Math.floor(from * samplesPerPath / 100) + 1; j < head * samplesPerPath / 100 && j < samplesPerPath; j++) {
              context.lineTo(points[j].x, points[j].y - tileTop);
            }
            context.lineTo(end.x, end.y - tileTop);
            context.globalAlpha = (.14 + index * .08) * (guide.center ? .86 : 1);
            context.stroke();
          });
        }
      }
      if (!paused) schedule();
    }

    function schedule() {
      if (!frame && context && !reduced.matches && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function measure() {
      const height = landing.clientHeight;
      width = landing.clientWidth;
      origin = landing.getBoundingClientRect().top + window.scrollY;
      centerTop = hero.offsetTop + hero.offsetHeight;
      middle.style.setProperty("--flow-top", `${centerTop}px`);
      if (!context || reduced.matches) return;
      const xScale = width / 1200;
      guides = paths.map(path => {
        const yScale = path.center ? (height - centerTop) / 1000 : height / 2500;
        const top = path.center ? centerTop : 0;
        return { ...path, points: path.points.map(point => ({ x: point.x * xScale, y: top + point.y * yScale })) };
      });
      scale = Math.min(window.devicePixelRatio || 1, 1.5);
      tileStep = Math.max(256, Math.ceil(window.innerHeight / 2));
      tileHeight = Math.min(height, window.innerHeight + tileStep * 2);
      const bufferWidth = Math.ceil(width * scale);
      const bufferHeight = Math.ceil(tileHeight * scale);
      if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
      if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
      canvas.style.height = `${tileHeight}px`;
      tileTop = -1;
      schedule();
    }

    function sync() {
      cancelAnimationFrame(frame);
      frame = lastTime = 0;
      measure();
    }

    measure();
    const size = new ResizeObserver(measure);
    size.observe(hero);
    size.observe(landing);
    window.addEventListener("resize", measure);
    if (paused) window.addEventListener("scroll", schedule, { passive: true });
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [paused]);

  return <>
    <svg ref={outer} className="landing-flows" viewBox="0 0 1200 2500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <Contours paths={streams} />
    </svg>
    <svg ref={center} className="landing-flows" viewBox="0 0 1200 1000" preserveAspectRatio="none" aria-hidden="true" focusable="false"
      style={{ top: "var(--flow-top, 100%)", height: "calc(100% - var(--flow-top, 100%))", opacity: .86,
        maskImage: "linear-gradient(to bottom, transparent, black 85px)" }}>
      <Contours paths={centerStreams} />
    </svg>
    <canvas ref={layer} className="landing-flow-pulses" aria-hidden="true" />
  </>;
}
