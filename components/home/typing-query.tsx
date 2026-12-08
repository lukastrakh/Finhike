"use client";

import { useEffect, useState } from "react";

import { useInView } from "@/components/use-in-view";

/**
 * The search box with an example query that types itself once on screen.
 * Decorative: screen readers get the whole query at once. With
 * prefers-reduced-motion the text is shown as is.
 */
export function TypingQuery({
  text,
  label,
  submit,
  msPerChar,
}: {
  text: string;
  label: string;
  submit: string;
  msPerChar: number;
}) {
  const { ref, inView } = useInView<HTMLDivElement>("0px");
  const [shown, setShown] = useState(text.length);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start hidden only when animation will run
    setAnimate(true);
    setShown(0);
  }, [text]);

  useEffect(() => {
    if (!animate || !inView) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= text.length) window.clearInterval(id);
    }, msPerChar);
    return () => window.clearInterval(id);
  }, [animate, inView, text, msPerChar]);

  const typing = animate && shown < text.length;
  return (
    <div ref={ref} className="flex min-h-14 items-stretch bg-night shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
      <p className="flex flex-1 items-center px-4 text-left text-snow sm:px-5">
        <span className="sr-only">
          {label}: {text}
        </span>
        <span aria-hidden="true">
          {text.slice(0, shown)}
          <span className={`ml-0.5 inline-block h-5 w-[2px] translate-y-[3px] bg-ember ${typing ? "" : "typing-caret"}`} />
        </span>
      </p>
      <span aria-hidden="true" className="flex items-center bg-ember px-5 font-semibold text-ink">
        {submit}
      </span>
    </div>
  );
}
