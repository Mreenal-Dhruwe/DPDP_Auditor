import { useId } from "react";

export type Junction = { offset: number; slope: number; light: number };

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

export default function WorkflowSpine() {
  const clip = useId();
  return <svg className="workflow-spine" aria-hidden="true" focusable="false">
    <defs><clipPath id={clip}><rect width="100%" height="0" /></clipPath></defs>
    <path className="workflow-filament" />
    <path className="workflow-core" />
    <path className="workflow-beam" clipPath={`url(#${clip})`} />
  </svg>;
}

export function wireTimeline(timeline: HTMLElement, rows: HTMLElement[]) {
  const svg = timeline.querySelector<SVGSVGElement>(".workflow-spine")!;
  const wires = svg.querySelectorAll("path");
  const clip = svg.querySelector("rect")!;
  const segments = rows.slice(1).map(() => ({ bow: 0, velocity: 0, target: 0 }));
  const junctions: Junction[] = [];
  let centers: number[] = [];
  let rail = 0;
  let compact = false;
  let frame = 0;
  let lastTime = 0;
  let tip = -1;
  let active = false;
  let catchIndex = -1;
  let pointer: { index: number; distance: number; time: number; y: number } | undefined;

  function direction(index: number) {
    return index % 2 === 0 ? -1 : 1;
  }

  function restingOffset(index: number) {
    return compact ? 4 + direction(index) * 4 : -direction(index) * 15;
  }

  function slope(index: number) {
    return compact ? .09 : direction(index) * .36;
  }

  // Y progresses linearly in both halves. The shared handles keep the wire
  // smooth across the bow and through each junction, even while it moves.
  function handles(index: number, start: number, end: number, bow: number) {
    const dy = (centers[index + 1] - centers[index]) / 6;
    const sweep = direction(index) * (compact ? -7 : 34);
    const middle = rail + (compact ? 5 : 0) + sweep + bow;
    return { first: start + slope(index) * dy, middle, last: end - slope(index + 1) * dy };
  }

  function paint() {
    const springEnergy = (spring?: typeof segments[number]) =>
      spring ? Math.abs(spring.bow) + Math.abs(spring.velocity) * .025 : 0;
    const xs = centers.map((_, index) => {
      const before = segments[index - 1];
      const after = segments[index];
      const offset = restingOffset(index) + ((before?.bow ?? 0) + (after?.bow ?? 0)) * .17;
      const light = Math.min(1, (springEnergy(before) + springEnergy(after)) / 26);
      const next = { offset, slope: slope(index), light };
      const previous = junctions[index];
      if (previous?.offset !== offset || previous.slope !== next.slope || previous.light !== light) {
        junctions[index] = next;
        rows[index].dispatchEvent(new CustomEvent<Junction>("workflow-junction", { detail: next }));
      }
      return rail + offset;
    });

    let path = `M ${xs[0]} ${centers[0]}`;
    segments.forEach((spring, index) => {
      const y = centers[index];
      const dy = (centers[index + 1] - y) / 6;
      const bow = spring.bow + (junctions[index].offset - restingOffset(index)
        + junctions[index + 1].offset - restingOffset(index + 1)) / 2;
      const end = xs[index + 1];
      const { first, middle, last } = handles(index, xs[index], end, bow);
      path += ` C ${first} ${y + dy} ${middle} ${y + dy * 2} ${middle} ${y + dy * 3}`;
      path += ` C ${middle} ${y + dy * 4} ${last} ${y + dy * 5} ${end} ${centers[index + 1]}`;
    });
    wires.forEach(wire => wire.setAttribute("d", path));
  }

  function setTip(y: number) {
    if (tip === y) return;
    tip = y;
    clip.setAttribute("height", String(Math.max(0, y)));
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = lastTime = 0;
    catchIndex = -1;
    pointer = undefined;
    segments.forEach(spring => { spring.bow = spring.velocity = spring.target = 0; });
  }

  function measure(nextCenters: number[], animate: boolean) {
    centers = nextCenters;
    const railPosition = getComputedStyle(timeline).getPropertyValue("--rail-center").trim();
    compact = !railPosition.endsWith("%");
    rail = compact ? parseFloat(railPosition) : timeline.getBoundingClientRect().width * parseFloat(railPosition) / 100;
    active = animate;
    if (!active) {
      stop();
      setTip(centers[centers.length - 1] + 2);
    }
    paint();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(time: number) {
    frame = 0;
    const dt = lastTime ? Math.min(.025, (time - lastTime) / 1000) : 1 / 60;
    let moving = false;
    const limit = compact ? 7 : 21;
    for (const spring of segments) {
      spring.velocity += ((spring.target - spring.bow) * 240 - spring.velocity * 9) * dt;
      spring.bow = clamp(spring.bow + spring.velocity * dt, limit);
      if (Math.abs(spring.target - spring.bow) < .04 && Math.abs(spring.velocity) < .6) {
        spring.bow = spring.target;
        spring.velocity = 0;
      } else {
        moving = true;
      }
    }
    paint();
    lastTime = moving ? time : 0;
    if (moving) schedule();
  }

  function release(sign: number, speed: number) {
    if (catchIndex < 0) return;
    const spring = segments[catchIndex];
    spring.target = 0;
    spring.velocity += sign * (compact ? .42 : 1) * (52 + speed * 105);
    const y = pointer?.y ?? centers[catchIndex];
    const nearest = y < (centers[catchIndex] + centers[catchIndex + 1]) / 2 ? catchIndex : catchIndex + 1;
    rows[nearest].dispatchEvent(new CustomEvent<number>("workflow-spine-pluck", { detail: sign * (35 + speed * 28) }));
    catchIndex = -1;
    schedule();
  }

  function leave() {
    release(Math.sign(pointer?.distance ?? 0) || 1, .12);
    pointer = undefined;
  }

  function move(event: PointerEvent) {
    if (!active || !centers.length || event.pointerType !== "mouse") return;
    if ((event.target as Element).closest(".workflow-card, .workflow-thread-hit")) return leave();
    const box = timeline.getBoundingClientRect();
    const y = event.clientY - box.top;
    const index = centers.findIndex((center, i) => i < segments.length && y >= center && y <= centers[i + 1]);
    if (index === -1 || !rows[index].hasAttribute("data-revealed")) return leave();

    const t = (y - centers[index]) / (centers[index + 1] - centers[index]);
    const start = rail + restingOffset(index);
    const end = rail + restingOffset(index + 1);
    const { first, middle, last } = handles(index, start, end, 0);
    const [x0, x1, x2, x3] = t < .5 ? [start, first, middle, middle] : [middle, middle, last, end];
    const u = (t * 2) % 1;
    const v = 1 - u;
    const x = t === 1 ? end : x0 * v ** 3 + 3 * x1 * v ** 2 * u + 3 * x2 * v * u ** 2 + x3 * u ** 3;
    const distance = event.clientX - box.left - x;
    if (pointer?.index !== index) leave();
    const delta = pointer ? distance - pointer.distance : 0;
    const speed = pointer ? Math.min(1.6, Math.abs(delta) / Math.max(8, event.timeStamp - pointer.time)) : 0;
    const crossed = pointer && pointer.distance * distance < 0 && Math.abs(delta) < 60;
    pointer = { index, distance, time: event.timeStamp, y };
    if (crossed || Math.abs(distance) < (compact ? 7 : 12)) catchIndex = index;
    if (catchIndex < 0) return;
    if (Math.abs(distance) > (compact ? 12 : 24)) release(Math.sign(distance), speed);
    else {
      segments[index].target = clamp(distance * .85, compact ? 6 : 19);
      schedule();
    }
  }

  function branchPluck(event: Event) {
    if (!active) return;
    const index = rows.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    const strength = (event as CustomEvent<number>).detail * (compact ? .45 : 1);
    if (index > 0) segments[index - 1].velocity += strength * .32;
    if (index < segments.length) segments[index].velocity += strength * .52;
    schedule();
  }

  timeline.addEventListener("pointermove", move);
  timeline.addEventListener("pointerleave", leave);
  timeline.addEventListener("workflow-branch-pluck", branchPluck);
  return {
    measure,
    setTip,
    destroy() {
      stop();
      timeline.removeEventListener("pointermove", move);
      timeline.removeEventListener("pointerleave", leave);
      timeline.removeEventListener("workflow-branch-pluck", branchPluck);
    },
  };
}
