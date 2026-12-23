"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { PixelReveal } from "@/components/ui/pixel-reveal";

/** How much of the card must be on screen before it builds. */
const VISIBLE_SHARE = 0.2;

interface RevealOnScrollProps {
  children: React.ReactNode;
  /** Shows the content straight away. Only read on mount. */
  skip: boolean;
  onReveal: () => void;
}

/** Builds its content from pixels the first time it scrolls into view. */
export function RevealOnScroll({ children, skip, onReveal }: RevealOnScrollProps) {
  const [isSkipped] = useState(skip);
  const [isInView, setIsInView] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reveal = useEffectEvent(() => {
    setIsInView(true);
    onReveal();
  });

  useEffect(() => {
    if (isSkipped || !box.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        reveal();
      },
      { threshold: VISIBLE_SHARE },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [isSkipped]);

  if (isSkipped) return children;
  return (
    <div ref={box} className="grid min-w-0">
      <PixelReveal play={isInView}>{children}</PixelReveal>
    </div>
  );
}
