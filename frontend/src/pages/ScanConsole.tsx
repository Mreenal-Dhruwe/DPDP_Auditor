import { useEffect, useRef } from "react";

const period = 4000;
const shades = ["#ffffff", "#e6e6e6", "#cdcdcd", "#b2b2b2", "#999999"];

// Like the reference, interleave rows of whole tokens with rows of separated glyphs.
const source = [
  "const rows = await db.read();",
  "for (const row of rows) {",
  "  row.id ??= uid();",
  "  const key = row.id;",
  "  const fields = keys(row);",
  "  for (let k of fields) {",
  "    cache.set(k, row[k]);",
  "    if (!valid(k)) continue;",
  "    let v = mask(row[k]);",
  "    log.write(key, k, v); }",
  "  const n = fields.length;",
  "  counts.set(key, n); }",
  "await log.flush();",
];

function makeRows() {
  return source.map((line, index) => {
    const splitLetters = index === 2 || index === 6 || index === 12;
    const parts = line.trim().split(splitLetters ? "" : " ");
    return {
      columns: line.trim().length,
      gap: splitLetters ? 0 : 1,
      parts: parts.map((text, i) => ({
        text,
        stops: spacingStops(i / (parts.length - 1), splitLetters),
        shade: shades[Math.floor(Math.random() * shades.length)],
      })),
    };
  });
}

// Each phase redistributes only the spare width, keeping both ends anchored
// and leaving enough room for every token even at maximum compression.
function spacingStops(position: number, splitLetters: boolean) {
  const middle = 0.5 + Math.tanh((position - 0.5) * 6) / (2 * Math.tanh(3));
  const right = splitLetters ? position ** 1.8 : 1 - (1 - position) ** 14;
  const left = splitLetters ? position ** 0.32 : position ** 14;
  return [position, right, middle, left, position];
}

export function ScanConsole({ done }: { done: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d");
    if (!ctx) return;

    const rows = makeRows();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    let frame = 0;
    let width = 0;
    let height = 0;
    let lineHeight = 0;
    let advance = 0;

    const draw = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const progress = reduced.matches ? 0 : (elapsed % period) / period;
      const phase = progress * 4;
      const index = Math.floor(phase);
      const mix = (1 - Math.cos((phase - index) * Math.PI)) / 2;
      const scroll = progress * rows.length;
      ctx.clearRect(0, 0, width, height);
      for (let i = Math.floor(scroll); i <= scroll + height / lineHeight; i++) {
        const row = rows[i % rows.length];
        const y = (i - scroll + 0.5) * lineHeight;
        const spare = Math.max(0, width - row.columns * advance);
        let x = 0;
        for (const { text, shade, stops } of row.parts) {
          const offset = (stops[index] + (stops[index + 1] - stops[index]) * mix) * spare;
          ctx.fillStyle = shade;
          ctx.fillText(text, x + offset, y);
          x += (text.length + row.gap) * advance;
        }
      }
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    };

    const refresh = () => {
      cancelAnimationFrame(frame);
      width = surface.clientWidth;
      height = surface.clientHeight;
      if (!width || !height || document.hidden) return;
      const scale = Math.min(devicePixelRatio, 2);
      surface.width = Math.round(width * scale);
      surface.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const fontSize = Math.min(16, Math.max(12, height / 20), width / 20);
      lineHeight = fontSize * 1.32;
      ctx.font = `500 ${fontSize}px Consolas, monospace`;
      ctx.textBaseline = "middle";
      advance = ctx.measureText("0").width;
      draw(performance.now());
    };

    const resize = new ResizeObserver(refresh);
    resize.observe(surface);
    reduced.addEventListener("change", refresh);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      reduced.removeEventListener("change", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return <canvas className="scan-console-code" ref={canvas} aria-hidden="true" data-done={done} />;
}
