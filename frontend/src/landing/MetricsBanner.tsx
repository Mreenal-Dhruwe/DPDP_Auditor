import { FileLock2, Layers3, ShieldCheck } from "lucide-react";
import { useLayoutEffect, useRef, type CSSProperties } from "react";

const metrics = [
  {
    value: "28",
    label: "DPDP rules checked on every scan",
    Icon: ShieldCheck,
    drums: [[0, 1, 2], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0]],
    rest: [2, 8],
  },
  {
    value: "3",
    label: "Evidence scopes: line, file, project",
    Icon: Layers3,
    drums: [[0, 1, 2, 3]],
    rest: [3],
  },
  {
    value: "0",
    label: "Lines of your code executed",
    Icon: FileLock2,
    drums: [[0, "–", 0]],
    rest: [2],
  },
];

const clamp = (n: number) => Math.max(0, Math.min(n, 1));

export default function MetricsBanner({ still }: { still: boolean }) {
  const banner = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (still) return;
    const card = banner.current!;
    const drums = Array.from(card.querySelectorAll<HTMLElement>(".pastel-drum"));
    let frame = 0;
    let previousTime = 0;

    function scrollProgress() {
      const viewport = window.innerHeight;
      const start = card.offsetTop - viewport * .88;
      const maxScroll = document.documentElement.scrollHeight - viewport;
      const end = Math.min(card.offsetTop - viewport * .43, maxScroll);
      return end <= start ? 1 : clamp((window.scrollY - start) / (end - start));
    }

    function paint(progress: number) {
      const rules = progress * 28;
      // Carry the tens only as the units roll from nine to zero.
      const tens = clamp(rules - 9) + clamp(rules - 19);
      const positions = [tens, rules % 10, progress * 3, progress * 2];
      drums.forEach((drum, index) => drum.style.setProperty("--dial-turn", String(positions[index])));
      const focus = 1 - (1 - clamp((progress - .6) / .4)) ** 2;
      card.style.setProperty("--dial-focus", String(focus));
    }

    let progress = scrollProgress();
    paint(progress);

    function update(time: number) {
      frame = 0;
      const target = scrollProgress();
      const elapsed = previousTime ? Math.min(time - previousTime, 48) : 1000 / 60;
      const distance = target - progress;
      if (distance) {
        progress = Math.abs(distance) < .0006 ? target : progress + distance * (1 - Math.exp(-elapsed / 115));
        paint(progress);
      }
      previousTime = progress === target ? 0 : time;
      if (progress !== target) schedule();
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    const resize = new ResizeObserver(schedule);
    resize.observe(card.parentElement!);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      drums.forEach(drum => drum.style.removeProperty("--dial-turn"));
      card.style.removeProperty("--dial-focus");
    };
  }, [still]);

  return <section ref={banner} className="pastel" aria-label="What every scan covers" data-pop-section data-pop>
    {metrics.map(({ value, label, Icon, drums, rest }) => {
      const space = label.indexOf(" ");
      return <div key={label} data-pop>
        <strong>
          <span className="sr-only">{value}</span>
          <span className="pastel-digits" aria-hidden="true">
            {drums.map((digits, index) => <span className="pastel-slot" key={index}>
              <span className="pastel-drum" style={{ "--dial-rest": rest[index] } as CSSProperties}>
                {digits.map((digit, i) => <span key={i}>{digit}</span>)}
              </span>
            </span>)}
          </span>
        </strong>
        <span className="pastel-caption">
          <span className="pastel-caption-lead"><Icon aria-hidden="true" />{label.slice(0, space)}</span>
          {label.slice(space)}
        </span>
      </div>;
    })}
  </section>;
}
