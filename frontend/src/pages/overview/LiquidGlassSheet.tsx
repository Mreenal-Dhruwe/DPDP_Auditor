import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import "./liquid-glass-sheet.css";

// transitions.dev Community Liquid Glass Sheet. Bake the rounded lens's displacement
// into a monochrome light texture at resize time. Only a native blur samples the
// moving backdrop, so sliding the sheet doesn't re-run SVG filters on the map.
function refractionMap(width: number, height: number) {
  const scale = Math.min(1, 192 / Math.max(width, height));
  const w = Math.max(8, Math.round(width * scale));
  const h = Math.max(8, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const image = ctx.createImageData(w, h);
  const halfW = w / 2;
  const halfH = h / 2;
  const radius = Math.min(28 * scale, halfW - 1, halfH - 1);
  const bezel = Math.max(3, (4 + .3 * Math.min(w, h) * .42) * scale);
  const distance = (x: number, y: number) => {
    const dx = Math.abs(x) - halfW + radius;
    const dy = Math.abs(y) - halfH + radius;
    return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - radius;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + .5 - halfW, py = y + .5 - halfH;
      const d = distance(px, py);
      const i = (y * w + x) * 4;
      const edge = Math.max(0, 1 - Math.abs(d) / bezel) ** .72;
      const rim = edge * edge * (3 - 2 * edge);
      const dx = distance(px + 1, py) - distance(px - 1, py);
      const dy = distance(px, py + 1) - distance(px, py - 1);
      const length = Math.hypot(dx, dy) || 1;
      const face = d <= 0 ? .18 * (1 - rim) : 0;
      const mx = dx / length * rim + px / halfW * face;
      const my = dy / length * rim + py / halfH * face;
      const u = px / halfW + mx * .2808;
      const v = py / halfH + my * .2808;
      // Two soft opposing reflections catch the curved bezel.
      const light = Math.exp(-((u + v + 1.22) ** 2) * 3) + .8 * Math.exp(-((u + v - 1.3) ** 2) * 4);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = (light * 38 + 4) * rim;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

// A filter change remounts the map at the same size. Reuse the last lens.
let lens: { width: number; height: number; texture: string } | undefined;

export function LiquidGlassSheet({ open, onClose, children }: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const start = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { inlineSize, blockSize } = entry.borderBoxSize[0];
      if (!inlineSize || !blockSize) return;
      if (!lens || lens.width !== inlineSize || lens.height !== blockSize) {
        lens = { width: inlineSize, height: blockSize, texture: refractionMap(inlineSize, blockSize) };
      }
      element.style.setProperty("--sheet-reflections", `url("${lens.texture}")`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function move(event: PointerEvent<HTMLButtonElement>) {
    if (start.current === null) return;
    const distance = event.clientY - start.current;
    const offset = distance >= 0 ? distance : -2 * (-distance) ** .6;
    sheet.current?.style.setProperty("--sheet-drag", `${offset}px`);
  }

  function release(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const distance = start.current === null ? 0 : event.clientY - start.current;
    start.current = null;
    const element = sheet.current;
    if (!element) return;
    delete element.dataset.dragging;
    element.style.removeProperty("--sheet-drag");
    if (!cancel && distance > 90) onClose();
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(
      ".audit-rule-toggle, [data-expanded=true] .audit-rule-actions button"
    ));
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? current + 1 : current < 0 ? items.length - 1 : current - 1;
    items[(next + items.length) % items.length].focus();
  }

  return (
    <>
      <div className="audit-glass-scrim" data-open={open} aria-hidden="true" onClick={onClose} />
      <div className="audit-landscape" data-open={open} aria-hidden="true" />
      <aside ref={sheet} id="audit-rules" onKeyDown={navigate} className="audit-rail audit-glass-sheet" data-open={open} inert={!open}
        aria-label="Matched rules">
        <div className="audit-glass-material" aria-hidden="true" />
        <button type="button" className="audit-sheet-handle" aria-label="Drag down to close matched rules"
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            start.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId);
            if (sheet.current) sheet.current.dataset.dragging = "true";
          }}
          onPointerMove={move} onPointerUp={event => release(event)}
          onLostPointerCapture={event => release(event, true)}
          onClick={event => { if (event.detail === 0) onClose(); }}>
          <span />
        </button>
        {children}
      </aside>
    </>
  );
}
