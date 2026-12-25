import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useOverviewReducedMotion } from "../pages/overview/useOverviewReducedMotion";
import "./stacked-table.css";

interface StackedTableProps<T> {
  rows: T[];
  pageSize: number;
  heading: string;
  columns?: ReactNode;
  initialIndex?: number;
  jumpToPage?: boolean;
  children: (item: T, expand: (() => void) | undefined, count: number) => ReactNode;
}

export function StackedTable<T>({
  rows, pageSize, heading, columns, initialIndex = -1, jumpToPage = false, children,
}: StackedTableProps<T>) {
  const reduced = useOverviewReducedMotion();
  const [page, setPage] = useState(Math.max(0, Math.floor(initialIndex / pageSize)));
  const table = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(initialIndex >= 0);
  const body = useRef<HTMLTableSectionElement>(null);
  const previousPage = useRef<number | null>(null);
  const [destination, setDestination] = useState<number | null>(null);
  const turning = destination !== null;

  // Swap rows only between the two halves of the wipe.
  const advanceCurtain = (animationName: string) => {
    if (destination === null) return;
    if (animationName === "audit-reveal") setDestination(null);
    else if (animationName === "audit-cover") setPage(destination);
  };

  useLayoutEffect(() => {
    if (reduced && destination !== null) {
      setPage(destination);
      setDestination(null);
    }
  }, [destination, reduced]);

  useLayoutEffect(() => {
    const section = body.current;
    const paging = previousPage.current !== page;
    previousPage.current = page;
    if (!section || !expanded || reduced || paging) return;
    const [first, ...rest] = Array.from(section.rows);
    if (!rest.length) return;

    // Start each row behind the first, including when a long path wraps.
    const offsets = rest.map(row => first.offsetTop - row.offsetTop);
    const animations = rest.map((row, index) => {
      const zIndex = rest.length - index;
      return row.animate([
        { transform: `translateY(${offsets[index]}px) scaleX(.96)`, zIndex },
        { transform: "none", zIndex },
      ], {
        duration: 450,
        delay: index * 32,
        easing: "cubic-bezier(.22, .85, .32, 1)",
        fill: "backwards",
      });
    });
    const wrapper = section.closest(".tablewrap");
    if (wrapper) {
      // Move the pager and charts down with the falling rows.
      const height = wrapper.getBoundingClientRect().height;
      const start = height - rest.reduce((sum, row) => sum + row.offsetHeight, 0);
      animations.push(wrapper.animate([
        { height: `${start}px` },
        { height: `${height}px` },
      ], { duration: 450 + (rest.length - 1) * 32, easing: "cubic-bezier(.22,.85,.32,1)" }));
    }
    return () => animations.forEach(animation => animation.cancel());
  }, [expanded, reduced, page]);
  const pages = Math.ceil(rows.length / pageSize);
  const pageRows = rows.slice(page * pageSize, (page + 1) * pageSize);
  const stacked = pageRows.length > 1 && !expanded;
  const turn = (next: number) => {
    if (turning || next === page || next < 0 || next >= pages) return;
    setDestination(next);
    table.current?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  };

  return (
    <div ref={table} className="audit-rows">
      <div className="tablewrap" data-stacked={stacked} aria-busy={turning}>
        <table inert={turning}>
          <thead>
            <tr>
              <th scope="col">
                {heading}
                {pageRows.length > 1 && (
                  <button className="audit-stack-toggle" aria-expanded={expanded} aria-controls="audit-page-rows"
                    onClick={() => setExpanded(!expanded)}>
                    {expanded ? "Collapse" : `Show ${pageRows.length}`} <ChevronDown size={14} />
                  </button>
                )}
              </th>
              {columns}
            </tr>
          </thead>
          <tbody id="audit-page-rows" ref={body}>
            {(stacked ? pageRows.slice(0, 1) : pageRows).map(row =>
              children(row, stacked ? () => setExpanded(true) : undefined, pageRows.length)
            )}
          </tbody>
        </table>
        {turning && !reduced && (
          <div className="audit-curtain" aria-hidden="true">
            <div onAnimationEnd={event => advanceCurtain(event.animationName)} />
          </div>
        )}
      </div>
      {pages > 1 && <div className="audit-pager tabular">
        <button className="icon-btn" aria-label="Previous page" disabled={!page || turning} onClick={() => turn(page - 1)}><ChevronLeft /></button>
        {jumpToPage ? (
          <label className="audit-page-jump">
            Page
            <select aria-label="Jump to findings page" aria-disabled={turning} value={(destination ?? page) + 1}
              onChange={event => turn(Number(event.target.value) - 1)}>
              {Array.from({ length: pages }, (_, index) => (
                <option key={index} value={index + 1}>{index + 1}</option>
              ))}
            </select>
            <span>of {pages}</span>
          </label>
        ) : <>{page + 1} / {pages}</>}
        <button className="icon-btn" aria-label="Next page" disabled={page + 1 >= pages || turning} onClick={() => turn(page + 1)}><ChevronRight /></button>
      </div>}
    </div>
  );
}
