import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import "./liquid-glass-sheet.css";

// The rounded displacement map is derived from the supplied transitions.dev Community sheet.
function refractionMap(width: number, height: number) {
  const scale = Math.min(1, 128 / Math.max(width, height));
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
  const bezel = Math.max(3, 13 * scale);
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
      const face = d <= 0 ? .10 * (1 - rim) : 0;
      image.data[i] = 128 + 127 * (dx / length * rim + (px / halfW) * face);
      image.data[i + 1] = 128 + 127 * (dy / length * rim + (py / halfH) * face);
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

export function LiquidGlassSheet({ open, onClose, children }: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const filterId = useId();
  const sheet = useRef<HTMLElement>(null);
  const start = useRef<number | null>(null);
  const [map, setMap] = useState("");

  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element || !CSS.supports("backdrop-filter", "url(#refraction)")) return;
    let size = "";
    function update() {
      if (!element) return;
      const { offsetWidth, offsetHeight } = element;
      if (!offsetWidth || !offsetHeight || size === `${offsetWidth}x${offsetHeight}`) return;
      size = `${offsetWidth}x${offsetHeight}`;
      setMap(refractionMap(offsetWidth, offsetHeight));
    }
    update();
    const observer = new ResizeObserver(update);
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

  return (
    <>
      {map && <svg className="audit-glass-defs" width="0" height="0" aria-hidden="true">
        <filter id={filterId} x="-.08" y="-.08" width="1.16" height="1.16" filterUnits="objectBoundingBox"
          primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
          <feImage href={map} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
          <feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="1" seed="7" result="noise" />
          <feDisplacementMap in="map" in2="noise" scale={.0036} xChannelSelector="R" yChannelSelector="G" result="lens" />
          <feDisplacementMap in="SourceGraphic" in2="lens" scale={.198} xChannelSelector="R" yChannelSelector="G" result="red" />
          <feColorMatrix in="red" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="redChannel" />
          <feDisplacementMap in="SourceGraphic" in2="lens" scale={.22} xChannelSelector="R" yChannelSelector="G" result="green" />
          <feColorMatrix in="green" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="greenChannel" />
          <feDisplacementMap in="SourceGraphic" in2="lens" scale={.246} xChannelSelector="R" yChannelSelector="G" result="blue" />
          <feColorMatrix in="blue" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blueChannel" />
          <feComposite in="redChannel" in2="greenChannel" operator="arithmetic" k2={1} k3={1} result="redGreen" />
          <feComposite in="redGreen" in2="blueChannel" operator="arithmetic" k2={1} k3={1} />
        </filter>
      </svg>}
      <div className="audit-glass-scrim" data-open={open} aria-hidden="true" />
      <aside ref={sheet} id="audit-rules" className="audit-rail audit-glass-sheet" data-open={open} inert={!open}
        aria-label="Matched rules" style={map ? { "--sheet-filter": `url("#${filterId}")` } as CSSProperties : undefined}>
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
