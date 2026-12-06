/**
 * The line under a quiz. It gave the number of questions in the quiz as "to answer", not the number left (Stage 6 live run: "0 of 2 right so
 * far (3 to answer)" with one question left). Kept apart from the component so it is tested without a screen.
 */
export const quizScore = (right: number, marked: number, total: number) => `${right} of ${marked} right${marked < total ? ` so far (${total - marked} to answer)` : ""}`;

/**
 * The order a question's choices are shown in. Models put the right answer first far more often than chance (Stage 6 live run: every one of
 * six questions had answer 0), so the choices are shuffled: the same way every time for the same question, so nothing moves between one
 * drawing and the next or after a reload. The answer is still checked against the choice itself, never its position.
 */
export function choiceOrder(question: string, choices: readonly string[]): number[] {
  let seed = 2166136261;
  for (const text of [question, ...choices]) for (let index = 0; index < text.length; index++) { seed ^= text.charCodeAt(index); seed = Math.imul(seed, 16777619); }
  const order = choices.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index--) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) ^ Math.imul(seed ^ (seed >>> 13), 3266489917);
    const pick = (seed >>> 0) % (index + 1);
    [order[index], order[pick]] = [order[pick]!, order[index]!];
  }
  return order;
}
