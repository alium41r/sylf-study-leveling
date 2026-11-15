/**
 * The line under a quiz. It gave the number of questions in the quiz as "to answer", not the number left (Stage 6 live run: "0 of 2 right so
 * far (3 to answer)" with one question left). Kept apart from the component so it is tested without a screen.
 */
export const quizScore = (right: number, marked: number, total: number) => `${right} of ${marked} right${marked < total ? ` so far (${total - marked} to answer)` : ""}`;
