import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PixelReveal } from "@/components/ui/pixel-reveal";

/** Previews of each step, using one made-up physician throughout. The box fills its grid area, so all three match in size. */
function Example({ play, children }: { play: boolean; children: React.ReactNode }) {
  return (
    <PixelReveal play={play} className="mt-6 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:mt-0">
      <Card role="figure" aria-label="Example" data-keep-motion className="min-w-0 p-5 text-sm">
        {/* Only this part starts grey. The box itself is navy from the first tile. */}
        <div data-pixel-content data-keep-motion className="flex flex-1 flex-col gap-4">
          <p className="text-xs text-muted-foreground">Example</p>
          <div className="flex flex-1 flex-col justify-evenly gap-3 wrap-anywhere">{children}</div>
        </div>
      </Card>
    </PixelReveal>
  );
}

export function ReadExample({ play }: { play: boolean }) {
  return (
    <Example play={play}>
      <dl className="grid gap-3">
        {[
          ["“Staff Cardiologist, July 2021 - Present”", "Attending since July 2021"],
          ["“New York State physician license, active”", "NY licence, active"],
          ["“English, fluent · French, fluent”", "English, French"],
        ].map(([quote, value]) => (
          <div key={value} className="grid gap-x-4 border-b border-line pb-3 last:border-0 last:pb-0 sm:grid-cols-2">
            <dt className="text-muted-foreground">{quote}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Example>
  );
}

export function CheckExample({ play }: { play: boolean }) {
  return (
    <Example play={play}>
      <p className="flex flex-wrap items-center justify-between gap-2 font-medium">
        Board status
        <Badge variant="warn" className="shrink whitespace-normal">
          Needs confirmation
        </Badge>
      </p>
      <p>Internal Medicine: eligible</p>
      <p className="text-warn">Your CV lists this as eligible, dated 2023-08. Has that changed?</p>
    </Example>
  );
}

export function MatchExample({ play }: { play: boolean }) {
  return (
    <Example play={play}>
      <div className="flex items-start justify-between gap-4">
        <p className="font-medium">
          General Cardiologist
          <span className="block font-normal text-muted-foreground">Burlington, VT</span>
        </p>
        <p className="text-4xl font-extralight tabular-nums">81%</p>
      </div>
      <p className="text-good">5.4 years as an attending in Cardiology; this role asks for 2.</p>
      <p className="text-warn">Couldn&apos;t confirm an active VT licence.</p>
    </Example>
  );
}
