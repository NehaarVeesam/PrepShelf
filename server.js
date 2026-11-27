"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { sectionSlug, formatSection } = require("./question-format");

const directory = path.join(__dirname, "questions");
const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/question-format.js", ["question-format.js", "text/javascript"]],
]);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function field(line, key, filename) {
  const prefix = `${key}:`;
  if (!line?.startsWith(prefix)) {
    throw new RequestError(500, `${filename} needs a ${key}: line. See the question template in the README.`);
  }
  return line.slice(prefix.length).trim();
}

function readLibrary() {
  const sections = new Map();
  const ids = new Set();
  for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith(".txt")) continue;
    const filename = path.join(directory, file.name);
    const [header, ...blocks] = fs.readFileSync(filename, "utf8")
      .replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/^---[ \t]*$/m);
    const name = field(header.trim(), "Section", file.name);
    const key = name.toLowerCase();
    if (!name || name.includes("\n") || sections.has(key)) {
      throw new RequestError(500, `${file.name} needs a unique, non-empty section name on one line.`);
    }
    const entries = blocks.map((block) => {
      const [idLine, questionLine, tagsLine, answerLine, ...lines] = block.replace(/^\n/, "").trimEnd().split("\n");
      const id = field(idLine, "ID", file.name);
      const question = field(questionLine, "Question", file.name);
      const tags = normalizeTags(field(tagsLine, "Tags", file.name).split(","));
      field(answerLine, "Answer", file.name);
      const answer = lines.map((line) => line.slice(2)).join("\n").trim();
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id) || !question || !answer
        || answerLine.trim() !== "Answer:" || lines.some((line) => line.trim() && !line.startsWith("  "))) {
        throw new RequestError(500, `Check the ID, question, and indented answer in ${file.name}.`);
      }
      ids.add(id);
      return { id, section: name, question, answer, tags };
    });
    sections.set(key, { name, filename, entries });
  }
  return sections;
}

function normalizeTags(tags) {
  return [...new Set(tags.map((tag) => tag.toLowerCase().trim()).filter(Boolean))];
}

function publicLibrary(sections) {
  const topics = [...sections.values()];
  return { sections: topics.map(({ name }) => name), questions: topics.flatMap(({ entries }) => entries) };
}

function sectionPath(section) {
  const base = sectionSlug(section);
  let filename = path.join(directory, `${base}.txt`);
  for (let suffix = 2; fs.existsSync(filename); suffix++) {
    filename = path.join(directory, `${base}-${suffix}.txt`);
  }
  return filename;
}

function writeSection({ filename, name, entries }) {
  const temp = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, formatSection(name, entries), { flag: "wx" });
    fs.renameSync(temp, filename);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function saveQuestion(data) {
  const { id, question, section, answer, tags } = data ?? {};
  if (typeof question !== "string" || !question.trim() || question.trim().length > 240 || /[\r\n]/.test(question)
    || typeof section !== "string" || !section.trim() || section.trim().length > 50 || /[\r\n]/.test(section)
    || typeof answer !== "string" || !answer.trim()
    || !Array.isArray(tags) || tags.some((tag) => typeof tag !== "string" || /[,\r\n]/.test(tag))
    || (id != null && typeof id !== "string")) {
    throw new RequestError(400, "Enter a valid question, answer, section, and comma-separated tags.");
  }

  const library = readLibrary();
  const key = section.trim().toLowerCase();
  const previous = id == null ? undefined : [...library.values()].find(({ entries }) => entries.some((entry) => entry.id === id));
  if (id != null && !previous) throw new RequestError(404, "This question was removed from the text files. Reload the library.");
  const target = library.get(key) ?? { name: section.trim(), filename: sectionPath(section.trim()), entries: [] };
  const entry = {
    id: id ?? randomUUID(),
    section: target.name,
    question: question.trim(),
    answer: answer.trim().replace(/\r\n?/g, "\n"),
    tags: normalizeTags(tags),
  };

  const next = {
    ...target,
    entries: previous === target
      ? target.entries.map((item) => item.id === id ? entry : item)
      : [entry, ...target.entries],
  };
  writeSection(next);
  if (previous && previous !== target) {
    const remaining = { ...previous, entries: previous.entries.filter((item) => item.id !== id) };
    try {
      writeSection(remaining);
    } catch (error) {
      if (library.has(key)) writeSection(target);
      else fs.unlinkSync(target.filename);
      throw error;
    }
    library.set(previous.name.toLowerCase(), remaining);
  }
  library.set(key, next);
  return { ...publicLibrary(library), entry };
}

async function readJson(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Send question data as JSON.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 256 * 1024) chunks.push(chunk);
  }
  if (size > 256 * 1024) throw new RequestError(413, "This question is too large to save.");
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "The question data could not be read.");
  }
}

function json(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

const server = http.createServer(async (request, response) => {
  const port = server.address().port;
  const host = request.headers.host;
  const allowed = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!allowed.includes(host) || (request.headers.origin && request.headers.origin !== `http://${host}`)) {
    return json(response, 403, { error: "Open PrepShelf from its local address." });
  }
  try {
    if (request.url === "/api/questions") {
      if (request.method === "GET") return json(response, 200, publicLibrary(readLibrary()));
      if (request.method === "POST") return json(response, 200, saveQuestion(await readJson(request)));
      return json(response, 405, { error: "Unsupported method." });
    }
    const asset = files.get(request.url);
    if (asset && request.method === "GET") {
      const [filename, type] = asset;
      const contents = fs.readFileSync(path.join(__dirname, filename));
      response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
      return response.end(contents);
    }
    return json(response, 404, { error: "Page not found." });
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error.message);
    return json(response, error.status ?? 500, { error: error.status ? error.message : "The question files could not be accessed." });
  }
});

server.listen(Number(process.env.IHUB_PORT ?? 8787), "127.0.0.1", () => {
  console.log(`PrepShelf is ready at http://127.0.0.1:${server.address().port}`);
});
