import { provisionsOf } from "../../lib/findings";
import type { Finding } from "../../types/contract";

export interface Point { x: number; y: number }
interface Vertex extends Point { z: number }
type Edge = [Vertex, Vertex];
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
// Keep the packed front view while giving every cluster room along the depth axis.
function vertex(x: number, y: number, depth: number) {
  const limit = Math.sqrt(Math.max(0, 246 ** 2 - x * x - y * y));
  return { x: round(x), y: round(y), z: round(Math.max(-limit, Math.min(limit, depth))) };
}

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
  const files = new Map<string, Vertex>();
  const fileLinks: Edge[] = [];
  const hubs = packed.map(({ id, hits, x, y, r }, i) => {
    const hub = vertex(x * scale, y * scale, Math.sin(i * GOLDEN_ANGLE + .54) * 135);
    const dots = hits.map((finding, j) => {
      const angle = (j + 1) * GOLDEN_ANGLE + i * 1.71 + Math.sin(j * 7) * .048;
      const dist = (r - 6) * scale * Math.sqrt((j + 2.2) / (hits.length + 1.2));
      const depth = hub.z + Math.cos(1.8 + j * 2.1 + i) * (r - 6) * scale * .84;
      return { finding, ...vertex(hub.x + Math.cos(angle) * dist, hub.y + Math.sin(angle) * dist, depth) };
    });
    // Cross-links connect consecutive matches in the same file. No synthetic dependencies.
    for (const dot of dots) {
      const file = dot.finding.file;
      if (!file) continue;
      const prev = files.get(file);
      if (prev) fileLinks.push([prev, dot]);
      files.set(file, dot);
    }
    const size = Math.min(9, 3.5 + Math.sqrt(hits.length));
    return { id, hits, hub, dots, size };
  });

  // The lighter network between rule hubs reflects shared legal provisions.
  const links: Edge[] = [];
  for (const [i, group] of hubs.entries()) {
    const refs = new Set(provisionsOf(group.hits[0]));
    for (let j = 0; j < i; j++) {
      if (provisionsOf(hubs[j].hits[0]).some(p => refs.has(p))) links.push([group.hub, hubs[j].hub]);
    }
  }
  return { hubs, links, fileLinks };
}

// Stippling gives the field its circular silhouette. It never represents a finding.
const field = Array.from({ length: 325 }, (_, i) => {
  const y = 1 - 2 * (i + .5) / 325;
  const r = Math.sqrt(1 - y * y);
  const angle = i * GOLDEN_ANGLE + Math.sin(i * 13) * .06;
  const distance = 279 - (i % 7) * 2;
  return { x: r * Math.cos(angle) * distance, y: y * distance, z: r * Math.sin(angle) * distance };
});

export type NetworkLayout = ReturnType<typeof layoutNetwork>;

// Bind once per report. Update the SVG hit targets and their wires together, without
// asking React to rebuild a tree of hundreds of accessible buttons on each frame.
export function projection(svg: SVGSVGElement, graph: NetworkLayout) {
  const fieldPaths = svg.querySelectorAll(".audit-field path");
  const shared = svg.querySelector(".audit-links-path")!;
  const files = svg.querySelector(".audit-file-links")!;
  const clusters = svg.querySelectorAll(".audit-cluster");
  const positions = new Map<Vertex, string>();
  const groups = graph.hubs.map(({ hub, dots }, i) => ({
    vertices: [hub, ...dots],
    nodes: clusters[i].querySelectorAll(".audit-hub, .audit-dot"),
    spokes: clusters[i].querySelector(".audit-spokes")!,
  }));
  const edges = (links: Edge[]) => links.map(([a, b]) => `M${positions.get(a)}L${positions.get(b)}`).join("");

  return (matrix: DOMMatrix) => {
    const { m11, m12, m13, m21, m22, m23, m31, m32, m33 } = matrix;
    const project = ({ x, y, z }: Vertex) => {
      const depth = x * m13 + y * m23 + z * m33;
      const scale = 1350 / (1350 - depth);
      const px = round(300 + scale * (x * m11 + y * m21 + z * m31));
      const py = round(300 + scale * (x * m12 + y * m22 + z * m32));
      return { point: `${px} ${py}`, depth, scale };
    };
    const sky = ["", "", ""];
    for (const star of field) {
      const { point, depth } = project(star);
      sky[depth < -90 ? 0 : depth < 90 ? 1 : 2] += `M${point}h.01`;
    }
    fieldPaths.forEach((path, i) => path.setAttribute("d", sky[i]));
    for (const { vertices, nodes, spokes } of groups) {
      let lines = "";
      let hub = "";
      vertices.forEach((v, i) => {
        const { point, scale } = project(v);
        positions.set(v, point);
        nodes[i].setAttribute("transform", `translate(${point}) scale(${scale.toFixed(2)})`);
        if (i === 0) hub = point;
        else lines += `M${hub}L${point}`;
      });
      spokes.setAttribute("d", lines);
    }
    shared.setAttribute("d", edges(graph.links));
    files.setAttribute("d", edges(graph.fileLinks));
  };
}
