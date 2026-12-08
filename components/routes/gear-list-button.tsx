"use client";

import { useState } from "react";

/** "Tee varustelista": the gear list comes in phase 1 step 8; until then the button explains that. */
export function GearListButton({ label, comingText }: { label: string; comingText: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex w-full flex-col gap-3 md:w-auto md:items-end">
      <button
        type="button"
        onClick={() => setShown(true)}
        aria-describedby={shown ? "gear-list-coming" : undefined}
        className="inline-flex min-h-16 w-full items-center justify-center bg-ember px-10 font-heading text-base font-extrabold uppercase tracking-wide text-ink hover:bg-snow md:w-auto md:text-lg"
      >
        {label} →
      </button>
      {shown && (
        <p id="gear-list-coming" role="status" className="max-w-[360px] text-sm leading-relaxed text-mist md:text-right">
          {comingText}
        </p>
      )}
    </div>
  );
}
