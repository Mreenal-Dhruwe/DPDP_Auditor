// Landing page (/): floating glass navigation, the Aurora hero (three-line clipped headline,
// strand pulses, parallax), right-hand copy and actions, the capability marquee and the
// pastel facts panel.

import { FileChartColumn, FileCode2, Fingerprint, GitFork, Layers3, Menu, Pause, Play, ShieldCheck, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { GlowButton } from "../components/GlowButton";
import { scanBase } from "../lib/paths";
import { useLastScope } from "../lib/scope";
import { DISCLAIMER } from "../types/contract";
import Aurora from "./Aurora";
import FlowLines from "./FlowLines";
import "./landing.css";

const capabilities = [
  [GitFork, "Git ingestion"],
  [FileCode2, "Code analysis"],
  [Fingerprint, "PII discovery"],
  [ShieldCheck, "Consent checks"],
  [Layers3, "Rule mapping"],
  [FileChartColumn, "SARIF reports"],
] as const;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function ProductNav({ expanded, close, paused }: { expanded: boolean; close: () => void; paused: boolean }) {
  const nav = useRef<HTMLElement>(null);
  const [hovered, setHovered] = useState<HTMLAnchorElement | null>(null);
  const [focused, setFocused] = useState<HTMLAnchorElement | null>(null);
  const [capsule, setCapsule] = useState({ x: 0, width: 0, top: 0, bottom: 0 });
  const active = hovered ?? focused;
  const reduced = usePrefersReducedMotion();
  const revealed = Boolean(active && capsule.width);

  useEffect(() => {
    const container = nav.current;
    if (!active || !container) return;
    const links = Array.from(container.querySelectorAll("a"));
    const measure = () => {
      if (!active.offsetWidth) return;
      const rowTop = active.offsetTop;
      const rowBottom = rowTop + active.offsetHeight;
      let top = 0;
      let bottom = 0;
      // For wrapped links, split the gap between rows so the glass stays on its row.
      for (const link of links) {
        if (link.offsetTop < rowTop) {
          top = Math.max(top, (link.offsetTop + link.offsetHeight + rowTop) / 2);
        } else if (link.offsetTop > rowTop) {
          bottom = Math.max(bottom, container.clientHeight - (rowBottom + link.offsetTop) / 2);
        }
      }
      setCapsule({ x: active.offsetLeft - 7, width: active.offsetWidth + 14, top, bottom });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    links.forEach(link => observer.observe(link));
    return () => observer.disconnect();
  }, [active]);

  return (
    <nav
      ref={nav}
      id="product-navigation"
      className={expanded ? "shown" : ""}
      aria-label="Product"
      onPointerOver={(event) => {
        if (event.pointerType !== "mouse") return;
        const link = (event.target as HTMLElement).closest("a");
        if (link) setHovered(link);
      }}
      onPointerLeave={() => setHovered(null)}
      onFocus={(event) => {
        if (event.target instanceof HTMLAnchorElement && event.target.matches(":focus-visible")) setFocused(event.target);
      }}
      onBlur={() => setFocused(null)}
    >
      {capsule.width > 0 && <motion.span
        aria-hidden="true"
        className="nav-glass"
        initial={{ ...capsule, opacity: 0 }}
        animate={{ ...capsule, opacity: revealed ? 1 : 0 }}
        transition={reduced || paused ? { duration: 0 } : { type: "spring", stiffness: 410, damping: 41, opacity: { duration: 0.16 } }}
      >
        <span className="nav-lens-surface" />
      </motion.span>}
      <a href="#platform" onClick={close}>
        Platform
      </a>
      <Link to="/scan">New scan</Link>
      <Link to="/samples">Saved samples</Link>
      <Link to="/rules">Rules</Link>
    </nav>
  );
}

function CapabilityStrip({ paused, toggle }: { paused: boolean; toggle: () => void }) {
  const Icon = paused ? Play : Pause;
  return (
    <section className="platform" id="platform" aria-labelledby="capability-caption" data-pop-section>
      <div className="capability-heading" data-pop>
        <p id="capability-caption" className="type-pixel">
          From repository to compliance report
        </p>
        <button
          type="button"
          className="motion-toggle"
          aria-label={paused ? "Resume landing animations" : "Pause landing animations"}
          aria-pressed={paused}
          title={paused ? "Resume animations" : "Pause animations"}
          onClick={toggle}
        >
          <Icon size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="capability-window" data-pop>
        <div className="capability-track">
          {[false, true].map((copy) => (
            <ul className="capability-set" key={String(copy)} aria-hidden={copy || undefined}>
              {capabilities.map(([CapabilityIcon, label]) => (
                <li key={label}>
                  <CapabilityIcon aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  const [menu, setMenu] = useState(false);
  const [paused, setPaused] = useState(false);
  const hero = useRef<HTMLElement>(null);
  const landing = useRef<HTMLElement>(null);
  const last = useLastScope(); // a scan this tab started; none on a fresh visit

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const paused = landing.current?.dataset.motionPaused === "true";
          entry.target.setAttribute("data-arrived", paused ? "settled" : "");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px 64px" });
    landing.current?.querySelectorAll("[data-pop-section]").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  function toggleMotion() {
    if (!paused) {
      landing.current?.querySelectorAll("[data-arrived]").forEach(section => {
        section.setAttribute("data-arrived", "settled");
      });
    }
    setPaused(!paused);
  }

  useEffect(() => {
    document.title = "DPDP Auditor · Audit your data flows";
    return () => {
      document.title = "DPDP Compliance Auditor";
    };
  }, []);

  return (
    <main ref={landing} className="landing" data-motion-paused={paused}>
      <FlowLines paused={paused} />
      <header className="floatnav" data-pop data-arrived="">
        <button
          className="menu icon-btn"
          type="button"
          onClick={() => setMenu(!menu)}
          aria-label="Toggle navigation"
          aria-expanded={menu}
          aria-controls="product-navigation"
        >
          {menu ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <ProductNav expanded={menu} close={() => setMenu(false)} paused={paused} />
        <GlowButton className="small workspace-link" tone="graphite" phase={2450} paused={paused} to={last ? scanBase(last.scanId) : "/scan"}>
          Open workspace
        </GlowButton>
      </header>
      <section className="hero" ref={hero}>
        <h1 className="sr-only">Audit your data flows.</h1>
        <div className="hero-art" data-arrived="">
          <Aurora hero={hero} paused={paused} />
        </div>
        <div className="hero-copy" data-pop-section>
          <p data-pop>Trace personal data through your codebase. Review privacy risks and map findings to India’s DPDP framework.</p>
          <div className="actions">
            <GlowButton to="/scan" phase={950} paused={paused} data-pop>
              Start a scan
            </GlowButton>
            <GlowButton to="/samples" tone="graphite" phase={1700} paused={paused} data-pop>
              View saved samples
            </GlowButton>
          </div>
        </div>
      </section>
      <CapabilityStrip paused={paused} toggle={toggleMotion} />
      <section className="pastel" aria-label="What every scan covers">
        {[
          ["28", "DPDP rules checked on every scan"],
          ["3", "Evidence scopes: line, file, project"],
          ["0", "Lines of your code executed"],
        ].map(([value, label]) => (
          <div key={label}>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </section>
      <footer className="landfoot" data-pop-section>
        <span data-pop>DPDP Auditor · Hackasol 5.0</span>
        <span data-pop>{DISCLAIMER}</span>
      </footer>
    </main>
  );
}
