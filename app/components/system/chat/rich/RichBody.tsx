"use client";

// One run of Sylvie's Markdown, drawn: ordinary Markdown (with maths, tables and checklists) goes to the shared renderer, and her richer
// pieces (callouts and checked ```flashcards, ```quiz, ```steps, ```chart, ```plot and ```svg payloads) are drawn here. Each block's
// state (a flipped card, a picked answer, a slider) lives only on screen.
import { memo, useMemo } from "react";
import { Info, Lightbulb, TriangleAlert } from "lucide-react";
import ChatText from "../ChatText";
import { splitRichBlocks, type CalloutTone, type RichSegment } from "@/lib/ai/sylvie/rich/blocks";
import type { Payload, PayloadKind } from "@/lib/ai/sylvie/rich/payloads";
import { Flashcards } from "./Flashcards";
import { Quiz } from "./Quiz";
import { WorkedSteps } from "./WorkedSteps";
import { ChartBlock } from "./ChartBlock";
import { PlotBlock } from "./PlotBlock";
import { SvgBlock } from "./SvgBlock";
import styles from "./Rich.module.css";

const PENDING_WORDS: Record<PayloadKind, string> = {
  svg: "Drawing a diagram…", chart: "Making a chart…", flashcards: "Writing flashcards…", quiz: "Writing a quiz…", steps: "Working through the steps…", plot: "Plotting a graph…",
};
const CALLOUT_TITLE: Record<CalloutTone, string> = { tip: "Tip", warning: "Watch out", note: "Note" };
const CALLOUT_ICON = { tip: Lightbulb, warning: TriangleAlert, note: Info } as const;

function PayloadBlock({ payload }: { payload: Payload }) {
  switch (payload.kind) {
    case "flashcards": return <Flashcards cards={payload.cards} />;
    case "quiz": return <Quiz questions={payload.questions} />;
    case "steps": return <WorkedSteps steps={payload.steps} />;
    case "chart": return <ChartBlock chart={payload.chart} />;
    case "plot": return <PlotBlock plot={payload.plot} />;
    case "svg": return <SvgBlock svg={payload.svg} />;
  }
}

function Segments({ segments, compact }: { segments: RichSegment[]; compact?: boolean }) {
  return <>{segments.map((segment, index) => {
    switch (segment.kind) {
      case "markdown": return <ChatText key={index} content={segment.text} compact={compact} />;
      case "payload": return <PayloadBlock key={index} payload={segment.payload} />;
      case "pending": return <div key={index} className={styles.pending} role="status"><span className={styles.pulse} aria-hidden="true" />{PENDING_WORDS[segment.payload]}</div>;
      case "callout": {
        const Icon = CALLOUT_ICON[segment.tone];
        return <aside key={index} className={`${styles.callout} ${styles[segment.tone]}`} role="note" aria-label={segment.title || CALLOUT_TITLE[segment.tone]}>
          <Icon size={17} aria-hidden="true" />
          <div className={styles.calloutBody}>
            <p className={styles.calloutTitle}>{segment.title || CALLOUT_TITLE[segment.tone]}</p>
            <Segments segments={segment.segments} compact />
          </div>
        </aside>;
      }
    }
  })}</>;
}

export const RichBody = memo(function RichBody({ text, live = false, compact }: { text: string; live?: boolean; compact?: boolean }) {
  const segments = useMemo(() => splitRichBlocks(text, { live }), [text, live]);
  if (segments.length === 1 && segments[0]!.kind === "markdown") return <ChatText content={segments[0]!.text} compact={compact} />;
  return <div className={styles.stack}><Segments segments={segments} compact={compact} /></div>;
});
