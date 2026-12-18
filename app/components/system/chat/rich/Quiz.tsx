"use client";

// A quiz from a checked ```quiz payload. A question with choices is answered by picking one, then says whether it was right and shows the
// explanation; a question without choices hides its answer until "Show answer". Choices are shown in a stable shuffled order (`choiceOrder`:
// models put the right answer first far more often than chance) and are marked by the choice itself, never its position. The score and the
// answers live only on screen; "Try again" clears them.
import { useId, useMemo, useState } from "react";
import { Check, CircleHelp, RotateCcw, X } from "lucide-react";
import ChatText from "../ChatText";
import type { QuizQuestion } from "@/lib/ai/sylvie/rich/payloads";
import { choiceOrder, quizScore } from "@/lib/ai/sylvie/rich/quiz-score";
import styles from "./Rich.module.css";

const LETTERS = "ABCDEF";
type Pick = number | "shown";

function Question({ item, number, verdictId, picked, onPick }: { item: QuizQuestion; number: number; verdictId: string; picked: Pick | undefined; onPick: (choice: Pick) => void }) {
  const answered = picked !== undefined;
  const order = useMemo(() => (item.choices ? choiceOrder(item.question, item.choices) : []), [item]);
  return <div className={styles.question}>
    <div className={styles.questionHead}>
      <span className={styles.number}>{number}.</span>
      <div style={{ flex: 1, minWidth: 0 }}><ChatText content={item.question} compact /></div>
    </div>
    {item.choices ? <div className={styles.choiceList} role="group" aria-label={`Choices for question ${number}`}>
      {order.map((index, position) => {
        const right = answered && index === item.answer;
        const wrong = answered && index === picked && index !== item.answer;
        return <button key={index} type="button" className={`${styles.choice} ${right ? styles.right : ""} ${wrong ? styles.wrong : ""}`} disabled={answered}
          aria-pressed={picked === index} onClick={() => onPick(index)}
          aria-describedby={answered ? verdictId : undefined}>
          <span className={styles.letter} aria-hidden="true">{LETTERS[position]}</span>
          <span className={styles.choiceText}><ChatText content={item.choices![index]!} inline /></span>
          {right ? <Check size={16} className={styles.rightText} aria-label="Right answer" /> : wrong ? <X size={16} className={styles.wrongText} aria-label="Not right" /> : null}
        </button>;
      })}
    </div> : answered ? <div className={styles.answerBox}>
      <span className={styles.label}>Answer</span>
      <ChatText content={item.answer} compact />
    </div> : <div><button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => onPick("shown")}><CircleHelp size={14} />Show answer</button></div>}
    {answered && item.choices ? <p id={verdictId} className={`${styles.verdict} ${picked === item.answer ? styles.rightText : styles.wrongText}`} role="status">
      {picked === item.answer ? "Right." : `Not quite. The answer is ${LETTERS[order.indexOf(item.answer)]}.`}
    </p> : null}
    {answered && item.explain ? <div className={`${styles.soft} ${styles.explain}`}><ChatText content={item.explain} compact /></div> : null}
  </div>;
}

export function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const quizId = useId();
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const choosing = questions.filter(item => item.choices);
  const marked = choosing.filter(item => picks[questions.indexOf(item)] !== undefined);
  const right = marked.filter(item => picks[questions.indexOf(item)] === item.answer).length;
  const touched = Object.keys(picks).length > 0;
  return <section className={styles.block} aria-label={`Quiz, ${questions.length} ${questions.length === 1 ? "question" : "questions"}`}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><CircleHelp size={13} aria-hidden="true" />Quiz · {questions.length} {questions.length === 1 ? "question" : "questions"}</span>
    </div>
    {questions.map((item, index) => <div key={index} className={styles.stack}>
      {index > 0 && <hr className={styles.divider} />}
      <Question item={item} number={index + 1} verdictId={`${quizId}-q${index + 1}-verdict`} picked={picks[index]} onPick={choice => setPicks(old => (old[index] !== undefined ? old : { ...old, [index]: choice }))} />
    </div>)}
    {touched && <div className={styles.row}>
      {choosing.length ? <span className={styles.soft} role="status">{quizScore(right, marked.length, choosing.length)}</span> : null}
      <span className={styles.spacer} />
      <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => setPicks({})}><RotateCcw size={14} />Try again</button>
    </div>}
  </section>;
}
