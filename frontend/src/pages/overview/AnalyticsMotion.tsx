import { animate } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useOverviewReducedMotion } from "./useOverviewReducedMotion";

export const Revealed = createContext(false);

export function AnalyticsCard({ className, children }: { className: string; children: ReactNode }) {
  const card = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const reduced = useOverviewReducedMotion();
  useEffect(() => {
    const element = card.current;
    if (!element || reduced) return;
    // Re-arm only below the viewport. Leaving through the top keeps the
    // finished chart intact when the reader scrolls back up. Extend the
    // observer above the page to also catch instant jumps back to the top.
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const bottom = entry.rootBounds?.bottom ?? window.innerHeight;
        if (entry.boundingClientRect.top >= bottom) setVisible(false);
        else if (entry.intersectionRatio >= .15) setVisible(true);
      }
    }, { rootMargin: `${document.documentElement.scrollHeight}px 0px 0px`, threshold: [0, .15] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduced]);
  const revealed = visible || !!reduced;
  return (
    <section className={className} ref={card} data-revealed={revealed}>
      <Revealed.Provider value={revealed}>{children}</Revealed.Provider>
    </section>
  );
}

export function CountUp({ value, delay = .12, summary = false }: { value: number; delay?: number; summary?: boolean }) {
  const text = useRef<HTMLSpanElement>(null);
  const current = useRef(0);
  const visible = useContext(Revealed);
  const reduced = useOverviewReducedMotion();
  useEffect(() => {
    const element = text.current;
    if (!element) return;
    if (!visible) {
      current.current = 0;
      if (!summary) element.textContent = "0";
      return;
    }
    if (reduced || current.current === value) {
      current.current = value;
      element.textContent = value.toLocaleString();
      return;
    }
    let shown = Math.round(current.current);
    element.textContent = shown.toLocaleString();
    const controls = animate(current.current, value, {
      duration: summary ? 1.65 : 1.2,
      delay,
      ease: summary ? [.33, 0, .25, 1] : [.22, 1, .36, 1],
      onUpdate(progress) {
        current.current = progress;
        const next = Math.round(progress);
        if (shown === next) return;
        shown = next;
        element.textContent = next.toLocaleString();
      },
    });
    return () => controls.stop();
  }, [delay, summary, value, visible, reduced]);

  return <>
    <span className="sr-only">{value.toLocaleString()}</span>
    <span ref={text} aria-hidden="true">{reduced ? value.toLocaleString() : "0"}</span>
  </>;
}

export function AnalyticsDial({ value, total, label, delay }: { value: number; total: number; label: string; delay?: number }) {
  const proportion = total ? value * 100 / total : 0;
  return (
    <div className="audit-analytics-dial">
      <div className="audit-analytics-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="40" />
          {proportion > 0 && <circle cx="50" cy="50" r="40" pathLength="100" strokeDasharray={`${proportion} 100`} />}
        </svg>
        <strong className="tabular"><CountUp value={value} delay={delay} /><small>/{total}</small></strong>
      </div>
      <span>{label}</span>
    </div>
  );
}
