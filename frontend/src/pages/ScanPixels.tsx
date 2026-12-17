import { useEffect, useRef } from "react";

const PITCH = 16;
const SQUARE = 5;
const RADIUS = 212;
const DIAMETER = RADIUS * 2;

function noise(column: number, row: number) {
  const value = Math.sin(column * 127.1 + row * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function drawPixels(context: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  context.clearRect(0, 0, DIAMETER, DIAMETER);
  context.fillStyle = "#e4e8ed";
  const firstColumn = Math.floor((x - RADIUS) / PITCH);
  const lastColumn = Math.floor((x + RADIUS) / PITCH);
  const firstRow = Math.floor((y - RADIUS) / PITCH);
  const lastRow = Math.floor((y + RADIUS) / PITCH);

  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      const dx = (column + 0.5) * PITCH - x;
      const dy = (row + 0.5) * PITCH - y;
      const distance = Math.hypot(dx, dy) / RADIUS;
      const falloff = 1 - distance;
      const visibility = Math.min(1, (falloff - noise(column, row) * 0.66) * 11);
      if (visibility <= 0) continue;

      // Keep every square the same size. Compress their spacing toward the pointer
      // and scatter the outer squares using stable offsets from the underlying grid.
      const spacing = 1 - 0.54 * falloff ** 2;
      const scatter = 5.5 * Math.sin(distance * Math.PI);
      const left = RADIUS - SQUARE / 2 + dx * spacing + (noise(column, row + 71) - 0.5) * scatter;
      const top = RADIUS - SQUARE / 2 + dy * spacing + (noise(column + 83, row) - 0.5) * scatter;

      context.globalAlpha = visibility * 0.72;
      context.fillRect(Math.round(left * scale) / scale, Math.round(top * scale) / scale, SQUARE, SQUARE);
    }
  }
}

export function ScanPixels() {
  const layer = useRef<HTMLDivElement>(null);
  const pixels = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const form = layer.current?.parentElement;
    const canvas = pixels.current;
    const context = canvas?.getContext("2d");
    if (!form || !canvas || !context) return;

    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let clientX = 0;
    let clientY = 0;

    const paint = () => {
      frame = 0;
      if (reducedMotion.matches) return;

      const bounds = form.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.round(DIAMETER * scale);
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
        context.setTransform(size / DIAMETER, 0, 0, size / DIAMETER, 0, 0);
      }
      const x = Math.round(clientX - bounds.left);
      const y = Math.round(clientY - bounds.top);
      drawPixels(context, x, y, size / DIAMETER);
      canvas.style.transform = `translate(${x - RADIUS}px, ${y - RADIUS}px)`;
      canvas.setAttribute("data-tracking", "");
    };

    const track = (event: MouseEvent) => {
      if (reducedMotion.matches || (event instanceof PointerEvent && event.pointerType === "touch")) return;
      clientX = event.clientX;
      clientY = event.clientY;
      // Paint the latest pointer position on the next frame without easing the center.
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      canvas.removeAttribute("data-tracking");
    };

    const leaveDrag = (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node) || !form.contains(event.relatedTarget)) clear();
    };

    form.addEventListener("pointermove", track);
    form.addEventListener("pointerleave", clear);
    form.addEventListener("dragover", track);
    form.addEventListener("dragleave", leaveDrag);
    form.addEventListener("drop", clear);
    reducedMotion.addEventListener("change", clear);
    return () => {
      clear();
      form.removeEventListener("pointermove", track);
      form.removeEventListener("pointerleave", clear);
      form.removeEventListener("dragover", track);
      form.removeEventListener("dragleave", leaveDrag);
      form.removeEventListener("drop", clear);
      reducedMotion.removeEventListener("change", clear);
    };
  }, []);

  return (
    <div ref={layer} className="scan-pixel-layer" aria-hidden="true">
      <canvas ref={pixels} style={{ width: DIAMETER, height: DIAMETER }} />
    </div>
  );
}
