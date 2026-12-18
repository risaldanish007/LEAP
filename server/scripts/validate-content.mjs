import { readFileSync } from "node:fs";

const path = new URL("../content/quiz/questions.json", import.meta.url);
let questions;
try {
  questions = JSON.parse(readFileSync(path, "utf8"));
} catch (error) {
  console.error(
    "Could not read valid JSON from server/content/quiz/questions.json.",
    error,
  );
  process.exit(1);
}
if (!Array.isArray(questions))
  throw new Error("The quiz question bank must be an array.");
const ids = new Set();
const texts = new Set();
const counts = { easy: 0, medium: 0, hard: 0 };
const normalizedAnswer = /^[a-z0-9]+(?: [a-z0-9]+)*$/;
for (const [index, question] of questions.entries()) {
  const label = `Question at index ${index}`;
  if (!question || typeof question !== "object")
    throw new Error(`${label} must be an object.`);
  if (
    typeof question.id !== "string" ||
    !/^q-\d{4,}$/.test(question.id) ||
    Number(question.id.slice(2)) < 1
  )
    throw new Error(`${label} has an invalid id.`);
  if (ids.has(question.id)) throw new Error(`Duplicate id ${question.id}.`);
  ids.add(question.id);
  if (typeof question.text !== "string" || !question.text.trim().endsWith("?"))
    throw new Error(`${question.id} text must end with "?".`);
  const normalizedText = question.text.trim();
  if (texts.has(normalizedText))
    throw new Error(`Duplicate question text ${normalizedText}.`);
  texts.add(normalizedText);
  if (!Object.hasOwn(counts, question.difficulty))
    throw new Error(`${question.id} has an invalid difficulty.`);
  if (!Array.isArray(question.answers) || question.answers.length === 0)
    throw new Error(`${question.id} needs at least one answer.`);
  const answers = new Set();
  for (const answer of question.answers) {
    if (typeof answer !== "string" || !normalizedAnswer.test(answer))
      throw new Error(`${question.id} has an answer that is not normalized.`);
    if (answers.has(answer))
      throw new Error(`${question.id} has a duplicate answer.`);
    answers.add(answer);
  }
  if (typeof question.active !== "boolean")
    throw new Error(`${question.id} needs an active boolean.`);
  if (question.active) counts[question.difficulty] += 1;
}
for (const [difficulty, count] of Object.entries(counts)) {
  if (count < 10)
    throw new Error(`At least 10 active ${difficulty} questions are required.`);
}
console.log(`Validated ${questions.length} CS Quiz questions.`);
