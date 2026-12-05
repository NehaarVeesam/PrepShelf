"use strict";

const questionCategories = Object.freeze(["Definitions", "Interview Questions", "Scenario-Based Questions", "Topic Blogs"]);
const defaultCategory = "Interview Questions";
const blogCategory = "Topic Blogs";
const legacyCategories = new Map([
  ["Basics", defaultCategory],
  ["Application", defaultCategory],
  ["Scenarios & Trade-offs", "Scenario-Based Questions"],
]);

function normalizeCategory(category) {
  return legacyCategories.get(category) ?? category ?? defaultCategory;
}

function validBlogUrl(value) {
  if (!/^https?:\/\//i.test(value) || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function sectionSlug(section) {
  const slug = section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(slug) ? slug : "section";
}

function formatSection(section, questions, subtopics = []) {
  const header = [`Section: ${section}`, ...Array.from(subtopics, (name) => `Subtopic: ${name}`)].join("\n");
  const blocks = questions.map(({ id, question, category, tags, answer, url, subtopic }) => [
    "---",
    `ID: ${id}`,
    `Question: ${question}`,
    `Category: ${normalizeCategory(category)}`,
    ...(subtopic ? [`Subtopic: ${subtopic}`] : []),
    `Tags: ${tags.join(", ")}`,
    ...(url ? [`URL: ${url}`] : []),
    "Answer:",
    ...answer.split("\n").map((line) => line ? `  ${line}` : ""),
  ].join("\n"));
  return [header, ...blocks].join("\n\n") + "\n";
}

if (typeof module !== "undefined") {
  module.exports = { questionCategories, defaultCategory, blogCategory, normalizeCategory, validBlogUrl, sectionSlug, formatSection };
}
