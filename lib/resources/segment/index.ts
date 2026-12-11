// Finding questions and their mark schemes in exam papers. Pure: takes text with positions (from pdf.js), returns regions.
export { pageLines, contentBand, documentLines } from "./lines";
export { segmentQuestionPaper, type QuestionPaperOptions } from "./question-paper";
export { segmentMarkScheme, pairMarkScheme } from "./mark-scheme";
export type * from "./types";
