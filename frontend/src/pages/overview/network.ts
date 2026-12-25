import { provisionsOf } from "../../lib/findings";
import type { Finding } from "../../types/contract";

export interface Point { x: number; y: number }
export interface RuleGroup {
  id: string;
  hits: Finding[];
}

export function groupRules(findings: Finding[]) {
  const groups = new Map<string, RuleGroup>();
  for (const hit of findings) {
    if (!groups.has(hit.rule_id)) groups.set(hit.rule_id, { id: hit.rule_id, hits: [] });
    groups.get(hit.rule_id)!.hits.push(hit);
  }
  return [...groups.values()].sort((a, b) => b.hits.length - a.hits.length);
}

// Fixed initial angles make the layout repeatable. Relax only the rule circles, then
// place individual matches in a sunflower pattern inside each circle (linear in hits).
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const round = (n: number) => Math.round(n * 10) / 10;
const segment = (a: Point, b: Point) => `M${a.x} ${a.y}L${b.x} ${b.y}`;

export function layoutNetwork(groups: RuleGroup[]) {
  const packed = groups.map((g, i) => {
    const angle = i * GOLDEN_ANGLE - 2.97;
    const distance = Math.sqrt(i + .3) * 36;
    return { ...g, x: distance * Math.cos(angle), y: distance * Math.sin(angle), r: 16 + Math.sqrt(g.hits.length) * 11 };
  });
  for (let pass = 0; pass < 80; pass++) {
    for (const [i, a] of packed.entries()) {
      a.x *= .987;
      a.y *= .98;
      for (let j = 0; j < i; j++) {
        const b = packed[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const dist = Math.hypot(dx, dy) || 1;
        const push = Math.max(0, (a.r + b.r - dist) / dist);
        const weight = b.r / (a.r + b.r);
        a.x += dx * push * weight;
        a.y += dy * push * weight;
        b.x -= dx * push * (1 - weight);
        b.y -= dy * push * (1 - weight);
      }
    }
  }

  const radius = Math.max(78, ...packed.map(p => Math.hypot(p.x, p.y) + p.r));
  const scale = 244 / radius;
  const files = new Map<string, Point>();
  let fileLinks = "";
  const hubs = packed.map(({ id, hits, x, y, r }, i) => {
    const hub = { x: round(300 + x * scale), y: round(300 + y * scale) };
    const dots = hits.map((finding, j) => {
      const angle = (j + 1) * GOLDEN_ANGLE + i * 1.71 + Math.sin(j * 7) * .048;
      const dist = (r - 6) * scale * Math.sqrt((j + 2.2) / (hits.length + 1.2));
      return { finding, x: round(hub.x + Math.cos(angle) * dist), y: round(hub.y + Math.sin(angle) * dist) };
    });
    // Cross-links connect consecutive matches in the same file. No synthetic dependencies.
    for (const dot of dots) {
      const file = dot.finding.file;
      if (!file) continue;
      const prev = files.get(file);
      if (prev) fileLinks += segment(prev, dot);
      files.set(file, dot);
    }
    const size = Math.min(9, 3.5 + Math.sqrt(hits.length));
    // Reserve clear space for a label. Dense clusters can rely on hover and the rail.
    const label = [-size - 14, size + 14, -size - 24, size + 24].find(offset =>
      dots.every(dot => Math.abs(dot.x - hub.x) > 34 || Math.abs(dot.y - hub.y - offset) > 12));
    return { id, hits, hub, dots, label, size, spokes: dots.map(dot => segment(hub, dot)).join("") };
  });

  // The lighter network between rule hubs reflects shared legal provisions.
  let links = "";
  for (const [i, group] of hubs.entries()) {
    const refs = new Set(provisionsOf(group.hits[0]));
    for (let j = 0; j < i; j++) {
      if (provisionsOf(hubs[j].hits[0]).some(p => refs.has(p))) links += segment(group.hub, hubs[j].hub);
    }
  }
  return { hubs, links, fileLinks };
}

// Stippling gives the field its circular silhouette. It never represents a finding.
export const field = (() => {
  let seed = 842781;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const paths = ["", "", ""];
  for (let i = 0; i < 325; i++) {
    const angle = i * GOLDEN_ANGLE + (random() - .5) * .16;
    const radius = i < 110 ? 244 + random() * 35 : Math.sqrt(random()) * 266;
    const point = {
      x: round(300 + Math.cos(angle) * radius),
      y: round(300 + Math.sin(angle) * radius),
    };
    paths[Math.floor(random() * paths.length)] += `M${point.x} ${point.y}h.01`;
  }
  return paths;
})();
