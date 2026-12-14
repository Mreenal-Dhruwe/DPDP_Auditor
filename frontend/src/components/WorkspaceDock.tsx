import { type LucideIcon } from "lucide-react";
import { motion, useSpring } from "motion/react";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import "./workspace-dock.css";

type DockItem = { to: string | null; label: string; icon: LucideIcon; active?: boolean };
const lensSpring = { stiffness: 360, damping: 24, mass: .68 };
const pointerSpring = { stiffness: 460, damping: 29, mass: .55 };

function DockOption({ item, index, count, hovered, reduced, onHover, onSelect }: {
  item: DockItem; index: number; count: number; hovered: number | null; reduced: boolean;
  onHover: (index: number | null) => void; onSelect: (keyboard: boolean) => void;
}) {
  const { to, label, icon: Icon, active } = item;
  const hot = index === hovered;
  const near = hovered !== null && Math.abs(index - hovered) === 1;
  const zoom = hot ? 1.04 : near ? 1.08 : 1;
  const nudge = near && hovered !== null ? Math.sign(index - hovered) * 5 : 0;
  const scale = useSpring(1, lensSpring);
  const spread = useSpring(0, lensSpring);
  const x = useSpring(0, pointerSpring);
  const y = useSpring(0, pointerSpring);

  useEffect(() => {
    if (reduced) {
      scale.jump(1);
      spread.jump(0);
      x.jump(0);
      y.jump(0);
      return;
    }
    scale.set(zoom);
    spread.set(nudge);
    if (!hot) {
      x.set(0);
      y.set(0);
    }
  }, [hot, zoom, nudge, reduced, scale, spread, x, y]);

  function follow(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse" || reduced) return;
    const box = event.currentTarget.getBoundingClientRect();
    x.set(((event.clientX - box.left) / box.width - .5) * 6);
    y.set(((event.clientY - box.top) / box.height - .5) * 6);
  }

  const events = {
    onPointerEnter: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse") onHover(index);
    },
    onPointerLeave: () => onHover(null),
    onPointerMove: follow,
  };
  const content = <>
    <span className="dock-reveal" aria-hidden="true">
      <motion.span className="dock-lens" style={{ scale, x: spread }}>
        <span className="dock-glass nav-lens-surface" />
        <motion.span className="dock-glyph" style={{ x, y }}><Icon /></motion.span>
        <span className="dock-tip">{label}</span>
      </motion.span>
    </span>
  </>;

  return <li className="dock-node" style={{
    "--dock-in": `${46 + (count - 1 - index) * 29}ms`,
    "--dock-out": `${index * 12}ms`,
  } as CSSProperties}>
    {to ? (
      <Link to={to} className="dock-orb" aria-label={label} aria-current={active ? "page" : undefined}
        onClick={event => onSelect(event.detail === 0)} {...events}>{content}</Link>
    ) : (
      <span className="dock-orb" role="link" aria-disabled="true"
        aria-label={`${label} (start a scan or open a saved sample first)`} {...events}>{content}</span>
    )}
  </li>;
}

export function WorkspaceDock({ items, children }: { items: DockItem[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const menu = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const { key } = useLocation();
  useEffect(() => { setOpen(false); }, [key]);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(preference.matches);
    preference.addEventListener("change", update);
    update();
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  function select(keyboard: boolean) {
    setOpen(false);
    if (keyboard) trigger.current?.focus({ preventScroll: true });
  }

  return (
    <header className="workspace-dock" data-open={open || undefined} style={{ "--dock-count": items.length } as CSSProperties}>
      <div className="dock-header">
        {children}
        <div className="dock-capsule">
          <span className="dock-shell" aria-hidden="true" />
          <button type="button" ref={trigger} className="dock-trigger"
            aria-label={open ? "Close workspace menu" : "Open workspace menu"} aria-expanded={open} aria-controls={menuId}
            onClick={() => { setHovered(null); setOpen(!open); }}>
            <span className="dock-bars" aria-hidden="true"><i /><i /><i /></span>
          </button>
          <nav ref={menu} className="dock-menu" id={menuId} aria-label="Workspace" inert={!open}>
            <ul className="dock-band">
              {items.map((item, index) => (
                <DockOption key={item.label} item={item} index={index} count={items.length} hovered={open ? hovered : null}
                  reduced={reduced} onHover={setHovered} onSelect={select} />
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
