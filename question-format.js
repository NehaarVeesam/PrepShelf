"use strict";

function sectionSlug(section) {
  const slug = section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(slug) ? slug : "section";
}

function formatSection(section, questions) {
  const blocks = questions.map(({ id, question, tags, answer }) => [
    "---",
    `ID: ${id}`,
    `Question: ${question}`,
    `Tags: ${tags.join(", ")}`,
    "Answer:",
    ...answer.split("\n").map((line) => line ? `  ${line}` : ""),
  ].join("\n"));
  return [`Section: ${section}`, ...blocks].join("\n\n") + "\n";
}

if (typeof module !== "undefined") module.exports = { sectionSlug, formatSection };
