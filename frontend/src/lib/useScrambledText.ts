import { useLayoutEffect, useState } from "react";

const SYMBOLS = "@#$%&*+=-_:;,.!?^~`|/()[]{}<>†‡※■□▪●○◆◇◊█░▒▓";
const DURATION_MS = 1000;
const FRAME_MS = 50;

export function useScrambledText(text: string) {
  const [scrambled, setScrambled] = useState<string | null>(null);

  useLayoutEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches || !text.trim()) {
      setScrambled(null);
      return;
    }

    const letters = Array.from(text);
    const shuffle = () => {
      setScrambled(letters.map((letter) => (
        /\s/u.test(letter) ? letter : SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
      )).join(""));
    };

    const end = performance.now() + DURATION_MS;
    const settle = () => {
      window.clearInterval(timer);
      setScrambled(null);
    };
    const timer = window.setInterval(() => {
      if (performance.now() >= end) settle();
      else shuffle();
    }, FRAME_MS);
    const onMotionChange = () => {
      if (reduced.matches) settle();
    };

    shuffle();
    reduced.addEventListener("change", onMotionChange);
    return () => {
      window.clearInterval(timer);
      reduced.removeEventListener("change", onMotionChange);
    };
  }, [text]);

  return scrambled;
}
