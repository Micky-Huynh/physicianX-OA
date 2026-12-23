"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckExample, MatchExample, ReadExample } from "./how-it-works-examples";
import { TypedClaim } from "./typed-claim";
import { useCardSlider } from "./use-card-slider";

const STEPS = [
  { id: "read", label: "Read", title: "We draft it from your CV", text: "No long form to fill in.", Example: ReadExample },
  { id: "check", label: "Check", title: "You settle what's unclear", text: "We ask instead of guessing.", Example: CheckExample },
  {
    id: "match",
    label: "Match",
    title: "You see the fit and the catch",
    text: "Every score comes with its reasons.",
    Example: MatchExample,
  },
];

/**
 * Three cards to swipe through. Each one types its claim and builds its figure every time it arrives.
 * They share the row's grid lines, so the text and the boxes sit in the same place and match in size on every card.
 */
export function HowItWorks() {
  const { active, started, goTo, track, row, handlers } = useCardSlider(STEPS.length);

  return (
    <section aria-label="How it works" className="frame mt-12 overflow-hidden p-4 sm:p-6">
      <Tabs value={STEPS[active].id} onValueChange={(id) => goTo(STEPS.findIndex((s) => s.id === id))} className="gap-0">
        <div className="flex items-center justify-between gap-4">
          <TabsList aria-label="How it works">
            {STEPS.map((s) => (
              <TabsTrigger key={s.id} value={s.id}>
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="hidden gap-2 sm:flex">
            <Button
              variant="outline"
              className="min-w-11 px-0"
              aria-label="Previous step"
              disabled={active === 0}
              onClick={() => goTo(active - 1)}
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="outline"
              className="min-w-11 px-0"
              aria-label="Next step"
              disabled={active === STEPS.length - 1}
              onClick={() => goTo(active + 1)}
            >
              <ChevronRightIcon aria-hidden />
            </Button>
          </div>
        </div>
        <div
          ref={track}
          data-testid="track"
          {...handlers}
          className="-mx-4 -mb-4 touch-pan-y touch-pinch-zoom overflow-clip sm:-mx-6 sm:-mb-6"
        >
          <div
            ref={row}
            data-keep-motion
            className="grid auto-cols-[100%] grid-flow-col grid-rows-[auto_auto_auto] will-change-transform sm:grid-rows-[1fr_1fr]"
          >
            {STEPS.map(({ id, title, text, Example }, i) => {
              const isStarted = started.includes(i);
              // Cleared once out of sight, so it plays from the start next time.
              const visit = isStarted ? "here" : "away";
              return (
                <TabsContent
                  key={id}
                  value={id}
                  forceMount
                  inert={i !== active}
                  className="row-span-3 grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-subgrid px-4 pt-6 pb-8 sm:row-span-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-x-10 sm:px-10"
                >
                  <TypedClaim key={`claim-${visit}`} title={title} text={text} playing={isStarted} />
                  <Example key={`figure-${visit}`} play={isStarted} />
                </TabsContent>
              );
            })}
          </div>
        </div>
      </Tabs>
    </section>
  );
}
