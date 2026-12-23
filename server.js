"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } = require("node:crypto");
const { questionCategories, blogCategory, normalizeCategory, validBlogUrl, sectionSlug, formatSection } = require("./question-format");

const directory = path.join(__dirname, "questions");
const imageDirectory = path.join(__dirname, "images");
const envFile = path.join(__dirname, ".env");
const onVercel = process.env.VERCEL === "1";
const hosted = onVercel && process.env.VERCEL_ENV !== "development";
if (!hosted && fs.existsSync(envFile)) process.loadEnvFile(envFile);
const { P_Username: username, P_Password: password } = process.env;
const credentials = username?.trim() && password?.trim() ? [digest(username), digest(password)] : null;
const sessionSecret = process.env.PREPSHELF_SESSION_SECRET ?? "";
const sessionKey = /^[a-f0-9]{64}$/i.test(sessionSecret) ? Buffer.from(sessionSecret, "hex") : null;
const hostedDomains = [
  process.env.PREPSHELF_HOST,
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined,
].filter(Boolean);
const sessionLifetime = hosted ? 60 * 60 : 8 * 60 * 60;
const signedOutLocation = "/login?signed-out=1";
const sessions = new Map();
let failedSignIns = [];
const imageTypes = {
  png: ["image/png", (bytes) => bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))],
  jpg: ["image/jpeg", (bytes) => bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))],
  gif: ["image/gif", (bytes) => /^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))],
  webp: ["image/webp", (bytes) => bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"],
};
const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]],
  ["/app.js", ["client.js", "text/javascript"]],
  ["/question-format.js", ["question-format.js", "text/javascript"]],
  ["/vendor/markdown-it.min.js", ["vendor/markdown-it.min.js", "text/javascript"]],
  ["/vendor/turndown.js", ["vendor/turndown.js", "text/javascript"]],
  ["/vendor/turndown-plugin-gfm.js", ["vendor/turndown-plugin-gfm.js", "text/javascript"]],
  ["/vendor/katex.min.js", ["vendor/katex.min.js", "text/javascript"]],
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
    throw new RequestError(500, `${filename} needs a ${key}: line. See the entry template in the README.`);
  }
  return line.slice(prefix.length).trim();
}

function trimBlankLines(answer) {
  const lines = answer.split("\n");
  const first = lines.findIndex((line) => line.trim());
  const last = lines.findLastIndex((line) => line.trim());
  return lines.slice(first, last + 1).join("\n");
}

function* topicFiles(folders, folder = "") {
  for (const entry of fs.readdirSync(path.join(directory, folder), { withFileTypes: true })) {
    const relative = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      folders.add(relative);
      yield* topicFiles(folders, relative);
    } else if (entry.isFile() && entry.name.endsWith(".txt")) {
      yield { relative, folder };
    }
  }
}

function readLibrary() {
  const sections = new Map();
  const folders = new Set();
  const topicNames = new Set();
  const ids = new Set();
  for (const { relative, folder } of topicFiles(folders)) {
    const filename = path.join(directory, relative);
    const [header, ...blocks] = fs.readFileSync(filename, "utf8")
      .replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/^---[ \t]*$/m);
    const [sectionLine, ...subtopicLines] = header.trim().split("\n").filter((line) => line.trim());
    const name = field(sectionLine, "Section", relative);
    const key = JSON.stringify([folder, name.toLowerCase()]);
    if (!name || topicNames.has(key)) {
      throw new RequestError(500, `${relative} needs a non-empty section name that is unique in its folder.`);
    }
    topicNames.add(key);
    const subtopics = new Map();
    for (const line of subtopicLines) {
      readSubtopic(line, subtopics, relative);
    }
    const entries = blocks.map((block) => {
      const [idLine, questionLine, ...details] = block.replace(/^\n/, "").split("\n");
      const id = field(idLine, "ID", relative);
      const question = field(questionLine, "Question", relative);
      const category = normalizeCategory(details[0]?.startsWith("Category:")
        ? field(details.shift(), "Category", relative) : undefined);
      if (!questionCategories.includes(category)) {
        throw new RequestError(500, `${relative} has an invalid category. Choose ${questionCategories.join(", ")}.`);
      }
      const subtopic = details[0]?.startsWith("Subtopic:") ? readSubtopic(details.shift(), subtopics, relative) : "";
      const tags = normalizeTags(field(details.shift(), "Tags", relative).split(","));
      const url = details[0]?.startsWith("URL:") ? field(details.shift(), "URL", relative) : "";
      const [answerLine, ...lines] = details;
      field(answerLine, "Answer", relative);
      const answer = trimBlankLines(lines.map((line) => line.slice(2)).join("\n"));
      if (url && (category !== blogCategory || !validBlogUrl(url))) {
        throw new RequestError(500, `Check the blog URL in ${relative}. Use an http or https link.`);
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id) || !question || (!answer && !url)
        || answerLine.trim() !== "Answer:" || lines.some((line) => line.trim() && !line.startsWith("  "))) {
        throw new RequestError(500, `Check the ID, title, and indented content in ${relative}.`);
      }
      ids.add(id);
      return { id, category, question, answer, tags, ...(url ? { url } : {}), ...(subtopic ? { subtopic } : {}) };
    });
    sections.set(relative, { id: relative, name, filename, folder, entries, subtopics });
  }
  return { sections, folders };
}

function normalizeTags(tags) {
  return [...new Set(tags.map((tag) => tag.toLowerCase().trim()).filter(Boolean))];
}

function publicLibrary({ sections, folders }) {
  const topics = [...sections.values()];
  return {
    readOnly: hosted,
    sections: topics.map(({ name }) => name),
    topics: topics.map(({ id, name, folder, subtopics }) => ({ id, name, folder, subtopics: [...subtopics.values()] })),
    folders: [...folders],
    topicFolders: Object.fromEntries(topics.map(({ name, folder }) => [name, folder])),
    subtopics: Object.fromEntries(topics.map(({ name, subtopics }) => [name, [...subtopics.values()]])),
    questions: topics.flatMap(({ id, name, entries }) => entries.map((entry) => ({ ...entry, section: name, topicId: id }))),
  };
}

function sectionPath(section, folder) {
  const base = sectionSlug(section);
  const destination = path.join(directory, folder);
  let filename = path.join(destination, `${base}.txt`);
  for (let suffix = 2; fs.existsSync(filename); suffix++) {
    filename = path.join(destination, `${base}-${suffix}.txt`);
  }
  return filename;
}

function writeAtomically(filename, contents) {
  const temp = path.join(path.dirname(filename), `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, contents, { flag: "wx" });
    fs.renameSync(temp, filename);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function writeSection({ filename, name, entries, subtopics }) {
  writeAtomically(filename, formatSection(name, entries, subtopics.values()));
}

function validTopicName(name) {
  return typeof name === "string" && Boolean(name.trim()) && name.trim().length <= 50 && !/[\r\n]/.test(name);
}

function registerSubtopic(subtopics, name) {
  const key = name.toLowerCase();
  if (!subtopics.has(key)) subtopics.set(key, name);
  return subtopics.get(key);
}

function readSubtopic(line, subtopics, filename) {
  const name = field(line, "Subtopic", filename);
  if (!validTopicName(name)) throw new RequestError(500, `Check the subtopic name in ${filename}.`);
  return registerSubtopic(subtopics, name);
}

function emptyTopic(name, folder = "") {
  const filename = sectionPath(name, folder);
  return { id: topicId(filename), name, folder, filename, entries: [], subtopics: new Map() };
}

function topicId(filename) {
  return path.relative(directory, filename).split(path.sep).join("/");
}

function findTopicInFolder(library, name, folder) {
  return [...library.sections.values()].find((topic) =>
    topic.folder === folder && topic.name.toLowerCase() === name.toLowerCase());
}

function findTopicByName(library, name) {
  const matches = [...library.sections.values()].filter((topic) => topic.name.toLowerCase() === name.toLowerCase());
  if (matches.length > 1) throw new RequestError(409, "More than one folder has this topic name. Choose its folder.");
  return matches[0];
}

function requireTopic(library, data) {
  const topic = data?.topicId !== undefined
    ? library.sections.get(data.topicId)
    : typeof data?.topic === "string" ? findTopicByName(library, data.topic.trim()) : undefined;
  if (!topic) throw new RequestError(404, "This topic is unavailable. Reload the library and choose a topic.");
  return topic;
}

function resolveFolder(library, folder = "") {
  if (folder !== "" && !library.folders.has(folder)) {
    throw new RequestError(404, "This folder is unavailable. Reload the library and choose a folder.");
  }
  return folder;
}

function createFolder(data) {
  const name = typeof data?.name === "string" ? data.name.trim() : "";
  if (!validTopicName(name) || /[<>:"/\\|?*\x00-\x1f]|\.$/.test(name)
    || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\s*\.|$)/i.test(name)) {
    throw new RequestError(400, "Enter a valid folder name up to 50 characters.");
  }
  const library = readLibrary();
  const parent = resolveFolder(library, data.folder);
  const folder = parent ? `${parent}/${name}` : name;
  const filename = path.join(directory, folder);
  if ([...library.folders].some((existing) => existing.toLowerCase() === folder.toLowerCase()) || fs.existsSync(filename)) {
    throw new RequestError(409, "A file or folder with that name already exists here.");
  }
  fs.mkdirSync(filename);
  library.folders.add(folder);
  return { ...publicLibrary(library), folder };
}

function createTopic(data) {
  if (!validTopicName(data?.name)) {
    throw new RequestError(400, "Enter a topic name of 1 to 50 characters.");
  }
  const name = data.name.trim();
  const library = readLibrary();
  const folder = resolveFolder(library, data.folder);
  if (findTopicInFolder(library, name, folder)) throw new RequestError(409, "This folder already has a topic with that name.");
  const topic = emptyTopic(name, folder);
  writeSection(topic);
  library.sections.set(topic.id, topic);
  return { ...publicLibrary(library), topic: name, topicId: topic.id };
}

function updateTopic(data) {
  const library = readLibrary();
  const topic = requireTopic(library, data);
  const name = data.name === undefined ? topic.name : data.name;
  if (!validTopicName(name)) throw new RequestError(400, "Enter a topic name of 1 to 50 characters.");
  const nextName = name.trim();
  const folder = resolveFolder(library, data.folder ?? topic.folder);
  const conflict = findTopicInFolder(library, nextName, folder);
  if (conflict && conflict !== topic) throw new RequestError(409, "This folder already has a topic with that name.");

  const rename = nextName !== topic.name;
  const destination = folder !== topic.folder || sectionSlug(nextName) !== sectionSlug(topic.name)
    ? sectionPath(nextName, folder) : topic.filename;
  const original = topic.filename;
  if (destination !== original) fs.renameSync(original, destination);
  try {
    if (rename) {
      const contents = fs.readFileSync(destination, "utf8").replace(
        /^([\uFEFF \t]*Section:)[^\r\n]*/m, (_, prefix) => `${prefix} ${nextName}`,
      );
      writeAtomically(destination, contents);
    }
  } catch (error) {
    if (destination !== original) fs.renameSync(destination, original);
    throw error;
  }
  library.sections.delete(topic.id);
  const nextId = topicId(destination);
  library.sections.set(nextId, { ...topic, id: nextId, name: nextName, filename: destination, folder });
  return { ...publicLibrary(library), topic: nextName, topicId: nextId };
}

function deleteTopic(data) {
  const library = readLibrary();
  const topic = requireTopic(library, data);
  fs.unlinkSync(topic.filename);
  library.sections.delete(topic.id);
  return publicLibrary(library);
}

function createSubtopic(data) {
  if (!validTopicName(data?.name)) throw new RequestError(400, "Enter a subtopic name of 1 to 50 characters.");
  const library = readLibrary();
  const topic = requireTopic(library, data);
  const name = data.name.trim();
  if (topic.subtopics.has(name.toLowerCase())) throw new RequestError(409, "This topic already has a subtopic with that name.");
  registerSubtopic(topic.subtopics, name);
  writeSection(topic);
  return { ...publicLibrary(library), topic: topic.name, topicId: topic.id, subtopic: name };
}

function saveQuestion(data) {
  const { id, question, section, category, answer, tags, url, subtopic, folder, topicId: destinationId } = data ?? {};
  if (typeof question !== "string" || !question.trim() || question.trim().length > 240 || /[\r\n]/.test(question)
    || (destinationId === undefined && !validTopicName(section))
    || typeof answer !== "string" || (url !== undefined && typeof url !== "string")
    || !Array.isArray(tags) || tags.some((tag) => typeof tag !== "string" || /[,\r\n]/.test(tag))
    || (id != null && typeof id !== "string")) {
    throw new RequestError(400, "Enter a valid title, topic, and comma-separated tags.");
  }
  if (subtopic !== undefined && subtopic !== "" && !validTopicName(subtopic)) {
    throw new RequestError(400, "Enter a subtopic name of 1 to 50 characters or leave it blank.");
  }

  const library = readLibrary();
  const { sections } = library;
  const previous = id == null ? undefined : [...sections.values()].find(({ entries }) => entries.some((entry) => entry.id === id));
  if (id != null && !previous) throw new RequestError(404, "This entry was removed from the text files. Reload the library.");
  const priorEntry = previous?.entries.find((entry) => entry.id === id);
  const entryCategory = normalizeCategory(category ?? priorEntry?.category);
  if (!questionCategories.includes(entryCategory)) throw new RequestError(400, "Choose a valid category.");
  const blogUrl = url === undefined ? priorEntry?.url ?? "" : url.trim();
  if (blogUrl && (entryCategory !== blogCategory || !validBlogUrl(blogUrl))) {
    throw new RequestError(400, "Use an http or https link for a topic blog.");
  }
  if (!answer.trim() && !blogUrl) throw new RequestError(400, "Enter content or provide a blog URL.");
  let target;
  if (destinationId !== undefined) {
    target = requireTopic(library, data);
  } else {
    const name = section.trim();
    target = folder === undefined ? findTopicByName(library, name)
      : findTopicInFolder(library, name, resolveFolder(library, folder));
    target ??= emptyTopic(name, folder ?? "");
  }
  const subtopics = new Map(target.subtopics);
  const selectedSubtopic = subtopic?.trim() ?? (previous === target ? priorEntry?.subtopic : "");
  const canonicalSubtopic = selectedSubtopic ? registerSubtopic(subtopics, selectedSubtopic) : "";
  const entry = {
    id: id ?? randomUUID(),
    category: entryCategory,
    question: question.trim(),
    answer: trimBlankLines(answer.replace(/\r\n?/g, "\n")),
    tags: normalizeTags(tags),
    ...(blogUrl ? { url: blogUrl } : {}),
    ...(canonicalSubtopic ? { subtopic: canonicalSubtopic } : {}),
  };

  const next = {
    ...target,
    subtopics,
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
      if (sections.has(target.id)) writeSection(target);
      else fs.unlinkSync(target.filename);
      throw error;
    }
    sections.set(previous.id, remaining);
  }
  sections.set(next.id, next);
  return { ...publicLibrary(library), entry: { ...entry, section: next.name, topicId: next.id } };
}

async function readBody(request, limit, sizeError) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  if (size > limit) throw new RequestError(413, sizeError);
  return Buffer.concat(chunks);
}

async function readJson(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Send data as JSON.");
  }
  const contents = await readBody(request, 256 * 1024, "The request is too large.");
  try {
    return JSON.parse(contents.toString("utf8"));
  } catch {
    throw new RequestError(400, "The request data could not be read.");
  }
}

async function saveImage(request) {
  const type = request.headers["content-type"]?.split(";")[0];
  const format = Object.entries(imageTypes).find(([, [mime]]) => mime === type);
  if (!format) throw new RequestError(415, "Choose a PNG, JPEG, GIF, or WebP image.");
  const [extension, [, valid]] = format;
  const bytes = await readBody(request, 10 * 1024 * 1024, "Choose an image up to 10 MB.");
  if (!valid(bytes)) throw new RequestError(400, "The image data does not match its file type.");
  const name = `${createHash("sha256").update(bytes).digest("hex")}.${extension}`;
  const filename = path.join(imageDirectory, name);
  fs.mkdirSync(imageDirectory, { recursive: true });
  if (!fs.existsSync(filename)) writeAtomically(filename, bytes);
  return { url: `/images/${name}` };
}

function json(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function signHostedToken(payload) {
  return createHmac("sha256", sessionKey).update(payload).update(credentials[0]).update(credentials[1]).digest();
}

function activeSession(request) {
  if (hosted) {
    if (!credentials || !sessionKey) return null;
    const match = /(?:^|;\s*)__Host-prepshelf_session=([a-f0-9]{32}\.(\d{13}))\.([a-f0-9]{64})(?:;|$)/
      .exec(request.headers.cookie ?? "");
    if (!match || Number(match[2]) <= Date.now()) return null;
    return timingSafeEqual(signHostedToken(match[1]), Buffer.from(match[3], "hex")) ? match[0] : null;
  }
  const token = /(?:^|;\s*)prepshelf_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie ?? "")?.[1];
  if (!token) return null;
  if (sessions.get(token) > Date.now()) return token;
  sessions.delete(token);
  return null;
}

function redirect(response, location, cookie) {
  const headers = { Location: location, "Cache-Control": "no-store" };
  if (cookie) headers["Set-Cookie"] = cookie;
  response.writeHead(303, headers);
  response.end();
}

function sessionCookie(token, maxAge) {
  const name = hosted ? "__Host-prepshelf_session" : "prepshelf_session";
  const secure = hosted ? "; Secure" : "";
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function loginPage(response, status = 200, message = "") {
  if (!credentials || (hosted && !sessionKey)) {
    status = 503;
    message = hosted ? "Sign-in is unavailable. Check the PrepShelf environment variables on Vercel."
      : "Set P_Username and P_Password in .env, then restart PrepShelf.";
  }
  const feedbackClass = status >= 400 ? "login-feedback error" : "login-feedback";
  const feedbackRole = status >= 400 ? "alert" : "status";
  const feedback = message
    ? `<p class="${feedbackClass}" role="${feedbackRole}">${message}</p>`
    : "";
  const html = fs.readFileSync(path.join(__dirname, "login.html"), "utf8").replace("<!-- login-message -->", feedback);
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  response.end(html);
}

async function signIn(request, response, currentSession) {
  if (!credentials || (hosted && !sessionKey)) return loginPage(response);
  if (request.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") {
    throw new RequestError(415, "Submit credentials through the PrepShelf sign-in form.");
  }
  const body = await readBody(request, 8 * 1024, "The sign-in request is too large.");
  const fields = new URLSearchParams(body.toString("utf8"));
  const now = Date.now();
  failedSignIns = failedSignIns.filter((time) => time > now - 60_000);
  if (failedSignIns.length >= 8) return loginPage(response, 429, "Too many attempts. Wait a minute and try again.");

  const validUsername = timingSafeEqual(digest(fields.get("username") ?? ""), credentials[0]);
  const validPassword = timingSafeEqual(digest(fields.get("password") ?? ""), credentials[1]);
  if (!validUsername || !validPassword) {
    failedSignIns.push(now);
    return loginPage(response, 401, "Incorrect username or password.");
  }
  failedSignIns = [];
  if (hosted) {
    const payload = `${randomBytes(16).toString("hex")}.${now + sessionLifetime * 1000}`;
    const token = `${payload}.${signHostedToken(payload).toString("hex")}`;
    return redirect(response, "/", sessionCookie(token, sessionLifetime));
  }
  for (const [token, expires] of sessions) {
    if (expires <= now) sessions.delete(token);
  }
  if (currentSession) sessions.delete(currentSession);
  const token = randomBytes(32).toString("hex");
  sessions.set(token, now + sessionLifetime * 1000);
  return redirect(response, "/", sessionCookie(token, sessionLifetime));
}

const server = http.createServer(async (request, response) => {
  const host = request.headers.host;
  const localPort = hosted ? null : server.address().port;
  const allowed = hosted ? hostedDomains : [`127.0.0.1:${localPort}`, `localhost:${localPort}`];
  const expectedOrigin = `${hosted ? "https" : "http"}://${host}`;
  if (!allowed.includes(host) || (request.headers.origin && request.headers.origin !== expectedOrigin)) {
    return json(response, 403, { error: hosted ? "Open PrepShelf from its configured domain." : "Open PrepShelf from its local address." });
  }
  try {
    const signedIn = activeSession(request);
    if (request.url === "/login") {
      if (request.method === "GET") return signedIn ? redirect(response, "/") : loginPage(response);
      if (request.method === "POST") return await signIn(request, response, signedIn);
      return json(response, 405, { error: "Unsupported method." });
    }
    if (request.url === "/logout" && request.method === "POST") {
      if (!hosted && signedIn) sessions.delete(signedIn);
      return redirect(response, signedOutLocation, sessionCookie("", 0));
    }
    if (request.url === signedOutLocation && request.method === "GET") {
      return signedIn ? redirect(response, "/") : loginPage(response, 200, "You’re signed out.");
    }
    if (request.url === "/signed-out" && request.method === "GET") {
      return redirect(response, signedIn ? "/" : signedOutLocation);
    }
    const publicAsset = request.method === "GET" && ["/styles.css", "/favicon.svg"].includes(request.url);
    if (!signedIn && !publicAsset) {
      if (request.method === "GET" && (request.url === "/" || request.url === "/index.html")) {
        return redirect(response, "/login");
      }
      return json(response, 401, { error: "Sign in to PrepShelf and try again." });
    }
    if (hosted && request.url.startsWith("/api/") && request.method !== "GET") {
      return json(response, 405, { error: "Edit your library locally, then push your updates." });
    }
    if (request.url === "/api/images" && request.method === "POST") {
      return json(response, 201, await saveImage(request));
    }
    const image = /^\/images\/([a-f0-9]{64}\.(png|jpg|gif|webp))$/.exec(request.url);
    if (image && request.method === "GET") {
      const filename = path.join(imageDirectory, image[1]);
      if (!fs.existsSync(filename)) return json(response, 404, { error: "Image not found." });
      const bytes = fs.readFileSync(filename);
      response.writeHead(200, { "Content-Type": imageTypes[image[2]][0], "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
      return response.end(bytes);
    }
    if (request.url === "/api/questions") {
      if (request.method === "GET") return json(response, 200, publicLibrary(readLibrary()));
      if (request.method === "POST") return json(response, 200, saveQuestion(await readJson(request)));
      return json(response, 405, { error: "Unsupported method." });
    }
    if (request.url === "/api/topics" && request.method === "POST") {
      return json(response, 201, createTopic(await readJson(request)));
    }
    if (request.url === "/api/folders" && request.method === "POST") {
      return json(response, 201, createFolder(await readJson(request)));
    }
    if (["/api/topics/update", "/api/topics/move"].includes(request.url) && request.method === "POST") {
      return json(response, 200, updateTopic(await readJson(request)));
    }
    if (request.url === "/api/topics" && request.method === "DELETE") {
      return json(response, 200, deleteTopic(await readJson(request)));
    }
    if (request.url === "/api/subtopics" && request.method === "POST") {
      return json(response, 201, createSubtopic(await readJson(request)));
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
    return json(response, error.status ?? 500, { error: error.status ? error.message : "PrepShelf could not access the local files." });
  }
});

const port = Number(onVercel ? process.env.PORT ?? 3000 : process.env.IHUB_PORT ?? 8787);
server.listen(port, onVercel ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(onVercel ? "PrepShelf server is ready." : `PrepShelf is ready at http://127.0.0.1:${server.address().port}`);
});
