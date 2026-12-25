import { useLayoutEffect, useRef } from "react";
import WorkflowDemo from "./WorkflowDemo";
import WorkflowSpine, { wireTimeline } from "./WorkflowSpine";
import WorkflowThread from "./WorkflowThread";
import "./workflow.css";

const steps = [
  {
    title: "New scan",
    detail: "Upload a ZIP archive or choose a public Git repository.",
    overview: "The scanner reads your source files in a temporary folder and deletes the folder after the scan.",
    points: ["Local ZIP upload", "Public Git clone", "Zero code execution"],
  },
  {
    title: "Scan progress",
    detail: "Follow the scanner as it reads the source and checks the rules.",
    overview: "The scanner indexes the source, looks for personal data and secrets, and runs checks for 28 DPDP rules.",
    points: ["Source indexing", "PII and secret detection", "Automated DPDP checks"],
  },
  {
    title: "Audit overview",
    detail: "Compare findings by severity and detection confidence.",
    overview: "See which findings need attention first and how much of the project and rule catalogue the scan covered.",
    points: ["Critical and high findings", "Files read and affected", "Rule coverage"],
  },
  {
    title: "Findings",
    detail: "Triage findings on the review board and track their status.",
    overview: "Search by rule or file path, filter by severity or confidence, and move findings through review.",
    points: ["Board or list view", "Open, Triaged, In progress, Resolved"],
  },
  {
    title: "Finding detail",
    detail: "Inspect the flagged line, masked evidence, and provision mapping.",
    overview: "Open the relevant file and line context with sensitive values masked. See the DPDP provision, why it applies, and a recommended fix.",
    points: ["Evidence and scope", "Provision mapping", "Recommended fix"],
  },
  {
    title: "Compliance report",
    detail: "Download the mapped findings and share the audit results.",
    overview: "Share a readable summary with stakeholders or use structured findings in your engineering workflow.",
    points: ["HTML or PDF for sharing", "SARIF for CI and code scanning", "JSON for structured data"],
  },
];

export default function WorkflowShowcase({ paused }: { paused: boolean }) {
  const section = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const root = section.current!;
    const timeline = root.querySelector<HTMLElement>(".workflow-timeline")!;
    const rows = Array.from(timeline.querySelectorAll<HTMLElement>(".workflow-slot"));
    const spine = wireTimeline(timeline, rows);
    const labels = rows.map(row => row.querySelector<HTMLElement>(".workflow-label")!);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const scroller = document.scrollingElement!;
    let anchors: { top: number; center: number }[] = [];
    let raf = 0;
    let needsMeasure = false;
    let pageTop = 0;
    let viewportHeight = 0;
    let maxScroll = 0;

    function draw() {
      if (!root.hasAttribute("data-animate")) return;

      const first = anchors[0].center;
      const last = anchors[anchors.length - 1].center;
      const scroll = scroller.scrollTop;
      const trigger = viewportHeight * .78 + scroll - pageTop;
      const revealLine = viewportHeight * .94 + scroll - pageTop;
      const remainingScroll = Math.max(0, maxScroll - scroll);
      // Complete the trace even when the final node can't reach 78% of a tall viewport.
      const end = Math.min(last, trigger + remainingScroll - 1);
      const progress = Math.max(0, Math.min(1, (trigger - first) / Math.max(1, end - first)));
      const tip = first + (last - first) * progress;

      spine.setTip(progress === 0 ? first : tip + (progress === 1 ? 2 : 0));
      rows.forEach((row, index) => {
        const anchor = anchors[index];
        const reached = trigger >= first && (progress === 1 || tip >= anchor.center - .01);
        row.toggleAttribute("data-reached", reached);
        if (reached || revealLine >= anchor.top) row.toggleAttribute("data-revealed", true);
      });
    }

    function measure() {
      const timelineTop = timeline.getBoundingClientRect().top;
      viewportHeight = document.documentElement.clientHeight;
      maxScroll = scroller.scrollHeight - viewportHeight;
      pageTop = timelineTop + scroller.scrollTop;
      const nodeRise = parseFloat(getComputedStyle(root).getPropertyValue("--node-rise"));
      const headerCenters = labels.map(label => {
        // Measure the header in layout coordinates, independently of hover tilt.
        const card = label.offsetParent as HTMLElement;
        return card.offsetTop + card.clientTop + label.offsetTop + label.offsetHeight / 2;
      });
      anchors = rows.map((row, index) => {
        const top = row.getBoundingClientRect().top - timelineTop;
        return { top, center: top + headerCenters[index] - nodeRise };
      });
      rows.forEach((row, index) => row.style.setProperty("--workflow-anchor", `${headerCenters[index]}px`));
      spine.measure(anchors.map(anchor => anchor.center), root.hasAttribute("data-animate"));
    }

    function schedule() {
      if (!raf) raf = requestAnimationFrame(update);
    }

    function update() {
      raf = 0;
      if (needsMeasure) {
        needsMeasure = false;
        measure();
      }
      draw();
    }

    function scheduleMeasure() {
      needsMeasure = true;
      schedule();
    }

    function configure() {
      cancelAnimationFrame(raf);
      raf = 0;
      root.toggleAttribute("data-animate", !paused && !reduce.matches);
      measure();
      draw();
    }

    configure();
    const resize = new ResizeObserver(scheduleMeasure);
    resize.observe(root.parentElement!);
    rows.forEach(row => resize.observe(row));
    labels.forEach(label => resize.observe(label));
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    reduce.addEventListener("change", configure);
    return () => {
      cancelAnimationFrame(raf);
      spine.destroy();
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", scheduleMeasure);
      reduce.removeEventListener("change", configure);
    };
  }, [paused]);

  return <section className="workflow" ref={section} aria-labelledby="workflow-title">
    <header className="workflow-heading heading" data-pop-section><div>
      <span className="chip type-pixel" data-pop>Workflow</span>
      <h2 id="workflow-title" data-pop>Inside the audit</h2>
      <p data-pop>Follow a repository from its first scan to a shareable compliance report.</p>
    </div></header>
    <div className="workflow-timeline" data-pop-section>
      <WorkflowSpine />
      <ol className="workflow-deck">
        {steps.map((card, i) =>
          <li className="workflow-slot" key={card.title}>
            <WorkflowThread paused={paused} />
            <WorkflowDemo {...card} step={i} paused={paused} />
          </li>)}
      </ol>
    </div>
  </section>;
}
