import { animate, useInView } from "motion/react";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { useOverviewReducedMotion } from "./useOverviewReducedMotion";

const Revealed = createContext(false);

export function AnalyticsCard({ className, children }: { className: string; children: ReactNode }) {
  const card = useRef<HTMLElement>(null);
  const visible = useInView(card, { once: true, amount: .23 });
  const reduced = useOverviewReducedMotion();
  return (
    <section className={className} ref={card} data-revealed={visible || !!reduced}>
      <Revealed.Provider value={visible}>{children}</Revealed.Provider>
    </section>
  );
}

export function CountUp({ value, delay = .12 }: { value: number; delay?: number }) {
  const text = useRef<HTMLSpanElement>(null);
  const current = useRef(0);
  const visible = useContext(Revealed);
  const reduced = useOverviewReducedMotion();
  useEffect(() => {
    const element = text.current;
    if (!element || !visible) return;
    if (reduced || current.current === value) {
      current.current = value;
      element.textContent = value.toLocaleString();
      return;
    }
    let shown = Math.round(current.current);
    const controls = animate(current.current, value, {
      duration: .85,
      delay,
      ease: [.22, 1, .36, 1],
      onUpdate(progress) {
        current.current = progress;
        const next = Math.round(progress);
        if (shown === next) return;
        shown = next;
        element.textContent = next.toLocaleString();
      },
    });
    return () => controls.stop();
  }, [delay, value, visible, reduced]);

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
