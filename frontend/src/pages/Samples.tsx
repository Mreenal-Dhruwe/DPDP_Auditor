// Saved samples (/samples): reports the scanner command line saved earlier, served by
// GET /api/samples. They are NOT the visitor's scans, never expire and are never loaded
// unless the visitor opens one from here (or from the landing page).

import { animate, stagger } from "motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, getSamples, type SampleInfo } from "../api";
import { SampleReportCard } from "../components/SampleReportCard";
import { Heading, LoadingStatus, Notice } from "../components/ui";
import { SEVERITIES } from "../types/contract";

function compareSeverity(a: SampleInfo, b: SampleInfo) {
  for (const severity of SEVERITIES) {
    const difference = b.by_severity[severity] - a.by_severity[severity];
    if (difference !== 0) return difference;
  }
  return a.target.localeCompare(b.target);
}

export function SamplesIndex() {
  const [samples, setSamples] = useState<SampleInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  useEffect(() => {
    let live = true;
    getSamples().then(
      (list) => live && setSamples([...list].sort(compareSeverity)),
      (e: unknown) => live && setError(e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);

  useLayoutEffect(() => {
    const list = grid.current;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    if (!list || preference.matches) return;

    // Shuffle the animation targets while keeping the reading and tab order.
    const cards = Array.from(list.querySelectorAll<HTMLLIElement>(":scope > li"));
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    cards.forEach((card) => {
      card.style.opacity = "0";
      card.style.transform = "scale(0)";
    });
    const entrance = animate(cards, { opacity: [0, 1], scale: [0, 1] }, {
      type: "spring", bounce: 0.4, duration: 0.38, delay: stagger(0.04),
    });
    const syncMotion = () => { if (preference.matches) entrance.complete(); };
    preference.addEventListener("change", syncMotion);
    return () => {
      preference.removeEventListener("change", syncMotion);
      entrance.cancel();
    };
  }, [samples]);

  return (
    <section className="page saved-samples arrive">
      <Heading
        eyebrow="Saved samples"
        title="Saved sample reports"
        sub="Reports the scanner's command line saved earlier, so you can look around before scanning anything. They are not your scans: nothing in them comes from your code, they never expire, and nothing you do here changes them."
      />
      {error && (
        <Notice kind="error" title="Saved samples are unavailable">
          {error}
        </Notice>
      )}
      {!error && samples === null && <LoadingStatus label="Loading saved samples…" />}
      {samples?.length === 0 && <Notice title="No saved samples">This server has no saved sample reports.</Notice>}
      {samples && samples.length > 0 && (
        <ul ref={grid} className="samplecards">
          {samples.map((sample) => <SampleReportCard key={sample.id} sample={sample} />)}
        </ul>
      )}
      <p className="footnote">
        Want a report of your own code? <Link className="textlink" to="/scan">Start a scan</Link>.
      </p>
    </section>
  );
}
