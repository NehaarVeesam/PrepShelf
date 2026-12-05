"use strict";

const navigation = document.querySelector("#sections");
const search = document.querySelector("#search");
const topicOutline = document.querySelector("#topic-outline");
const subtopicFilters = document.querySelector("#subtopic-filters");
const addSubtopic = document.querySelector("#add-subtopic");
const categoryFilters = document.querySelector("#category-filters");
const tagFilters = document.querySelector("#tag-filters");
const results = document.querySelector("#questions");
const sectionTitle = document.querySelector("#section-title");
const resultCount = document.querySelector("#result-count");
const randomButton = document.querySelector("#random-question");
const showAllButton = document.querySelector("#show-all");
const editor = document.querySelector("#editor");
const form = document.querySelector("#question-form");
const answerInput = document.querySelector("#answer-input");
const attachButton = document.querySelector("#attach-image");
const imageInput = document.querySelector("#image-file");
const previewButton = document.querySelector("#toggle-preview");
const answerPreview = document.querySelector("#answer-preview");
const editorError = document.querySelector("#editor-error");
const notice = document.querySelector("#notice");
const addQuestion = document.querySelector("#add-question");
const addTopic = document.querySelector("#add-topic");
const topicEditor = document.querySelector("#topic-editor");
const topicForm = document.querySelector("#topic-form");
const topicName = topicForm.elements.topicName;
const topicError = document.querySelector("#topic-error");
const cancelTopic = document.querySelector("#cancel-topic");
const saveTopic = document.querySelector("#save-topic");
const sectionInput = form.elements.section;
const subtopicInput = form.elements.subtopic;
const saveButton = document.querySelector("#save-question");
const categoryInput = form.elements.category;
const blogUrlInput = form.elements.url;
const allQuestions = Symbol("all entries");
const savedQuestions = Symbol("saved questions");
const bookmarkKey = "i-hub-bookmarks";
const markdown = window.markdownit({ html: false, breaks: true });
const mathDelimiters = [
  ["\\\\[", "\\\\]", true],
  ["\\\\(", "\\\\)", false],
  ["\\[", "\\]", true],
  ["\\(", "\\)", false],
  ["$$", "$$", true],
];
markdown.inline.ruler.before("escape", "latex", (state, silent) => {
  const delimiter = mathDelimiters.find(([open]) => state.src.startsWith(open, state.pos));
  if (!delimiter) return false;
  const [open, close, display] = delimiter;
  const start = state.pos + open.length;
  const end = state.src.indexOf(close, start);
  if (end < start || end + close.length > state.posMax) return false;
  const formula = state.src.slice(start, end).trim();
  if (!formula) return false;
  if (!silent) {
    const token = state.push("latex", "", 0);
    token.content = formula;
    token.meta = { display };
  }
  state.pos = end + close.length;
  return true;
});
markdown.renderer.rules.latex = (tokens, index) => {
  const token = tokens[index];
  return window.katex.renderToString(token.content, {
    displayMode: token.meta.display,
    output: "mathml",
    throwOnError: false,
    trust: false,
    maxExpand: 500,
    maxSize: 20,
  });
};
const pasteConverter = new window.TurndownService({
  headingStyle: "atx",
  bulletListMarker: "-",
  codeBlockStyle: "fenced",
  preformattedCode: true,
});
pasteConverter.use(window.turndownPluginGfm.tables);
const mathAnnotation = 'annotation[encoding="application/x-tex"]';
pasteConverter.addRule("latex", {
  filter: (node) => node.matches(".katex, .katex-display, math") && Boolean(node.querySelector(mathAnnotation)),
  replacement: (_, node) => {
    const formula = node.querySelector(mathAnnotation).textContent;
    return node.matches(".katex-display, math[display='block']") || node.querySelector("math[display='block']")
      ? "\n\n\\[" + formula + "\\]\n\n"
      : "\\(" + formula + "\\)";
  },
});
let library = { questions: [], sections: [] };
let saved = [];
let legacy;
try {
  legacy = JSON.parse(localStorage.getItem("i-hub-library-v1"));
  saved = JSON.parse(localStorage.getItem(bookmarkKey)) ?? legacy?.saved ?? [];
} catch {}
let activeSection = allQuestions;
let activeSubtopic = null;
let activeCategory = null;
let topicParent = null;
let randomQuestionId = null;
const selectedTags = new Set();
const openAnswers = new Set();
let editedId = null;
let noticeTimer;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(className, label, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

function announce(message) {
  window.clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 3500);
}

function saveBookmarks(bookmarks) {
  try {
    localStorage.setItem(bookmarkKey, JSON.stringify(bookmarks));
    saved = bookmarks;
    return true;
  } catch {
    return false;
  }
}

function sections() {
  return library.sections;
}

function sectionQuestions() {
  if (activeSection === allQuestions) return library.questions;
  if (activeSection === savedQuestions) {
    return library.questions.filter((question) => saved.includes(question.id));
  }
  return library.questions.filter((question) => question.section === activeSection);
}

function renderSections() {
  const items = [
    [allQuestions, "All entries", library.questions.length],
    ...sections().map((section) => [
      section, section, library.questions.filter((question) => question.section === section).length,
    ]),
    [savedQuestions, "Saved for review", library.questions.filter((question) => saved.includes(question.id)).length],
  ];

  navigation.replaceChildren(...items.map(([section, label, count], index) => {
    const item = button("section-button", undefined, () => {
      selectSection(section);
      navigation.children[index]?.focus();
    });
    if (section === savedQuestions) item.classList.add("saved-section");
    item.setAttribute("aria-pressed", String(section === activeSection));
    item.append(element("span", "", label), element("span", "section-count", count));
    return item;
  }));
}

function renderSubtopics(questions) {
  topicOutline.hidden = typeof activeSection !== "string";
  const names = topicOutline.hidden ? [] : library.subtopics?.[activeSection] ?? [];
  subtopicFilters.hidden = names.length === 0;
  if (subtopicFilters.hidden) return;

  const choices = [[null, "Whole topic"], ["", "Main topic only"], ...names.map((name) => [name, name])];
  subtopicFilters.replaceChildren(...choices.map(([value, label], index) => {
    const count = value === null ? questions.length : questions.filter((entry) => (entry.subtopic ?? "") === value).length;
    const item = button("category-button", undefined, () => {
      activeSubtopic = value;
      randomQuestionId = null;
      renderQuestions();
      subtopicFilters.children[index]?.focus();
    });
    item.setAttribute("aria-pressed", String(value === activeSubtopic));
    item.append(element("span", "", label), element("span", "section-count", count));
    return item;
  }));
}

function renderCategories(questions) {
  categoryFilters.hidden = typeof activeSection !== "string";
  if (categoryFilters.hidden) return;

  categoryFilters.replaceChildren(...[null, ...questionCategories].map((category, index) => {
    const count = category ? questions.filter((question) => question.category === category).length : questions.length;
    const item = button("category-button", undefined, () => {
      activeCategory = category;
      randomQuestionId = null;
      renderQuestions();
      categoryFilters.children[index]?.focus();
    });
    item.setAttribute("aria-pressed", String(category === activeCategory));
    item.append(element("span", "", category ?? "All"), element("span", "section-count", count));
    return item;
  }));
}

function tagButton(tag) {
  const chip = button("tag", tag, () => {
    if (selectedTags.has(tag)) selectedTags.delete(tag);
    else selectedTags.add(tag);
    randomQuestionId = null;
    renderQuestions();
    [...tagFilters.children].find((filter) => filter.textContent === tag)?.focus();
  });
  chip.setAttribute("aria-pressed", String(selectedTags.has(tag)));
  return chip;
}

function renderAnswer(container, source) {
  container.innerHTML = markdown.render(source);
  for (const block of container.querySelectorAll("pre")) {
    block.tabIndex = 0;
  }
}

function questionCard(question, grouped = false) {
  const card = element("article", "question-card");
  const header = element("div", "card-header");
  const heading = element(grouped ? "h4" : "h3", "card-title");
  const indicator = element("span", "indicator");
  const answer = element("div", "answer markdown");
  const toggle = button("question-toggle", undefined, () => {
    if (openAnswers.has(question.id)) openAnswers.delete(question.id);
    else openAnswers.add(question.id);
    updateAnswer();
  });

  function updateAnswer() {
    const expanded = openAnswers.has(question.id);
    indicator.textContent = expanded ? "−" : "+";
    toggle.setAttribute("aria-expanded", String(expanded));
    answer.hidden = !expanded;
    if (expanded && !answer.hasChildNodes()) {
      if (question.answer) renderAnswer(answer, question.answer);
      if (question.url) {
        const link = element("a", "blog-link", "Open blog");
        link.href = question.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-label", "Open blog in a new tab");
        answer.append(link);
      }
    }
  }

  indicator.setAttribute("aria-hidden", "true");
  answer.id = `answer-${question.id}`;
  toggle.setAttribute("aria-controls", answer.id);
  toggle.append(indicator, element("span", "", question.question));
  updateAnswer();
  heading.append(toggle);

  const actions = element("div", "card-actions");
  const edit = button("icon-button", "✎", () => openEditor(question));
  edit.setAttribute("aria-label", "Edit entry");
  edit.title = "Edit entry";
  const bookmark = button("icon-button", "", () => {
    const alreadySaved = saved.includes(question.id);
    const bookmarks = alreadySaved ? saved.filter((id) => id !== question.id) : [...saved, question.id];
    if (!saveBookmarks(bookmarks)) {
      announce("Browser storage is unavailable. The bookmark could not be saved.");
      return;
    }
    renderSections();
    if (activeSection === savedQuestions) {
      renderQuestions();
      navigation.lastElementChild.focus();
    } else {
      updateBookmark();
    }
    announce(alreadySaved ? "Removed from review." : "Saved for review.");
  });

  function updateBookmark() {
    const bookmarked = saved.includes(question.id);
    bookmark.textContent = bookmarked ? "★" : "☆";
    bookmark.setAttribute("aria-pressed", String(bookmarked));
  }

  bookmark.setAttribute("aria-label", "Save for review");
  bookmark.title = "Save for review";
  updateBookmark();
  actions.append(bookmark, edit);
  header.append(heading, actions);
  const meta = element("div", "card-meta");
  if (typeof activeSection === "symbol") {
    meta.append(element("span", "card-section", question.section));
  }
  if (activeSubtopic === null && question.subtopic) {
    meta.append(element("span", "card-subtopic", question.subtopic));
  }
  if (!grouped && !activeCategory) {
    meta.append(element("span", "card-category", question.category));
  }
  if (question.tags.length) {
    const tags = element("div", "card-tags");
    tags.append(...question.tags.map(tagButton));
    meta.append(tags);
  }
  card.append(header);
  if (meta.childElementCount) card.append(meta);
  card.append(answer);
  return card;
}

function renderQuestionGroups(questions) {
  const groups = [];
  for (const category of questionCategories) {
    const entries = questions.filter((question) => question.category === category);
    if (!entries.length) continue;
    const group = element("section", "category-questions");
    group.append(element("h3", "category-heading", category), ...entries.map((question) => questionCard(question, true)));
    groups.push(group);
  }
  results.replaceChildren(...groups);
}

function renderQuestions(pickRandom = false) {
  sectionTitle.textContent = activeSection === allQuestions ? "All entries"
    : activeSection === savedQuestions ? "Saved for review" : activeSection;
  const allTopicQuestions = sectionQuestions();
  renderSubtopics(allTopicQuestions);
  const topicQuestions = activeSubtopic === null ? allTopicQuestions
    : allTopicQuestions.filter((question) => (question.subtopic ?? "") === activeSubtopic);
  renderCategories(topicQuestions);
  const inSection = activeCategory ? topicQuestions.filter((question) => question.category === activeCategory) : topicQuestions;
  const tags = [...new Set(inSection.flatMap((question) => question.tags))].sort((a, b) => a.localeCompare(b));
  for (const tag of selectedTags) {
    if (!tags.includes(tag)) selectedTags.delete(tag);
  }
  tagFilters.replaceChildren(...tags.map(tagButton));

  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = inSection.filter((question) => {
    const searchable = [question.question, question.answer, question.section, question.subtopic, question.category, question.url, ...question.tags].join(" ").toLowerCase();
    return terms.every((term) => searchable.includes(term))
      && [...selectedTags].every((tag) => question.tags.includes(tag));
  });
  const practice = matching.filter((question) =>
    question.category === defaultCategory || question.category === "Scenario-Based Questions");
  if (pickRandom && practice.length) {
    const choices = practice.length === 1 ? practice : practice.filter((question) => question.id !== randomQuestionId);
    randomQuestionId = choices[Math.floor(Math.random() * choices.length)].id;
    openAnswers.delete(randomQuestionId);
  }
  const randomQuestion = practice.find((question) => question.id === randomQuestionId);
  if (!randomQuestion) randomQuestionId = null;
  randomButton.hidden = activeCategory === "Definitions" || activeCategory === blogCategory;
  randomButton.disabled = practice.length === 0;
  randomButton.textContent = randomQuestion && practice.length > 1 ? "Pick another" : "Random question";
  showAllButton.hidden = !randomQuestion;
  resultCount.textContent = randomQuestion
    ? (practice.length > 1 ? `1 of ${practice.length} questions` : "1 question")
    : `${matching.length} ${matching.length === 1 ? "entry" : "entries"}`;
  const visible = randomQuestion ? [randomQuestion] : matching;
  if (typeof activeSection === "string" && !activeCategory && !randomQuestion) {
    renderQuestionGroups(visible);
  } else {
    results.replaceChildren(...visible.map((question) => questionCard(question)));
  }
  if (pickRandom) results.querySelector(".question-toggle")?.focus();
  if (matching.length) return;

  const empty = element("div", "empty");
  if (terms.length || selectedTags.size) {
    const clear = button("secondary", "Clear filters", () => {
      search.value = "";
      selectedTags.clear();
      renderQuestions();
      search.focus();
    });
    empty.append(element("p", "", "No entries match your search and tags."), clear);
  } else {
    if (activeSection === savedQuestions) {
      empty.append(element("p", "", "Use the star on any entry to save it for review."));
    } else {
      empty.append(
        element("p", "", activeCategory ? `No entries in ${activeCategory} yet.` : "There are no entries here yet."),
        button("secondary", "Add entry", () => openEditor()),
      );
    }
  }
  results.append(empty);
}

function render() {
  renderSections();
  renderQuestions();
}

function selectSection(section, category = null, subtopic = null) {
  activeSection = section;
  activeSubtopic = subtopic;
  activeCategory = category;
  randomQuestionId = null;
  selectedTags.clear();
  render();
}

function openEditor(question) {
  editedId = question?.id ?? null;
  form.reset();
  setPreview(false);
  editorError.hidden = true;
  document.querySelector("#editor-title").textContent = question ? "Edit entry" : "Add entry";
  const options = document.querySelector("#section-options");
  options.replaceChildren(...sections().map((section) => {
    const option = element("option");
    option.value = section;
    return option;
  }));
  form.elements.question.value = question?.question ?? "";
  answerInput.value = question?.answer ?? "";
  sectionInput.value = question?.section ?? (typeof activeSection === "string" ? activeSection : "");
  subtopicInput.value = question ? question.subtopic ?? "" : activeSubtopic ?? "";
  updateSubtopicOptions();
  categoryInput.value = question?.category ?? activeCategory ?? defaultCategory;
  blogUrlInput.value = question?.url ?? "";
  form.elements.tags.value = question?.tags.join(", ") ?? "";
  updateEditorFields();
  editor.showModal();
}

function updateSubtopicOptions() {
  const section = sections().find((name) => name.toLowerCase() === sectionInput.value.trim().toLowerCase());
  const names = section === undefined ? [] : library.subtopics?.[section] ?? [];
  document.querySelector("#subtopic-options").replaceChildren(...names.map((name) => new Option(name, name)));
}

function updateEditorFields() {
  const isBlog = categoryInput.value === blogCategory;
  const isDefinition = categoryInput.value === "Definitions";
  document.querySelector("#entry-title-label").textContent = isBlog ? "Blog title" : isDefinition ? "Term" : "Question";
  document.querySelector("#entry-content-label").textContent = isBlog ? "Article or notes" : isDefinition ? "Definition" : "Answer";
  document.querySelector("#blog-url-field").hidden = !isBlog;
  blogUrlInput.disabled = !isBlog;
  answerInput.required = !isBlog;
}

function refreshPreview() {
  if (answerInput.value.trim()) renderAnswer(answerPreview, answerInput.value);
  else answerPreview.replaceChildren(element("p", "hint", "Your formatted text will appear here."));
}

function setPreview(visible) {
  answerPreview.hidden = !visible;
  previewButton.setAttribute("aria-expanded", String(visible));
  previewButton.textContent = visible ? "Hide preview" : "Show preview";
  if (visible) refreshPreview();
  else answerPreview.replaceChildren();
}

function convertClipboardHtml(html, plainText) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  if (!content.querySelector(mathAnnotation) && mathDelimiters.some(([open, close]) =>
    plainText.includes(open) && plainText.includes(close))) return "";
  for (const node of content.querySelectorAll("script, style, button, svg, iframe, object, embed, [role='toolbar']")) {
    node.remove();
  }

  const formatting = "h1, h2, h3, h4, h5, h6, strong, b, em, i, a[href], ul, ol, pre, code, table, blockquote, hr, math, .katex";
  if (plainText && !content.querySelector(formatting)) return "";

  for (const block of content.querySelectorAll("pre")) {
    const code = block.querySelector("code") ?? document.createElement("code");
    if (!block.contains(code)) code.textContent = block.textContent;
    block.replaceChildren(code);
  }
  for (const table of content.querySelectorAll("table")) {
    const heading = table.rows[0];
    if (!heading) table.remove();
    else if (heading.parentElement.tagName !== "THEAD") table.createTHead().append(heading);
  }
  return pasteConverter.turndown(content);
}

function insertEditorText(text, start = answerInput.selectionStart, end = answerInput.selectionEnd) {
  answerInput.setRangeText(text, start, end, "end");
  if (!answerPreview.hidden) refreshPreview();
}

async function attachImage(file, altText) {
  const start = answerInput.selectionStart;
  const end = answerInput.selectionEnd;
  const closeButton = document.querySelector("#close-editor");
  const cancelButton = document.querySelector("#cancel-editor");
  const controls = [attachButton, saveButton, closeButton, cancelButton];
  controls.forEach((control) => { control.disabled = true; });
  answerInput.readOnly = true;
  editorError.hidden = true;
  attachButton.textContent = "Attaching…";
  try {
    const response = await fetch("/api/images", { method: "POST", headers: { "Content-Type": file.type }, body: file });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    const before = start === 0 || answerInput.value.slice(0, start).endsWith("\n\n") ? "" : "\n\n";
    const after = end === answerInput.value.length || answerInput.value.slice(end).startsWith("\n\n") ? "" : "\n\n";
    insertEditorText(before + "![" + altText + "](" + data.url + ")" + after, start, end);
  } catch (error) {
    editorError.textContent = error.message || "The image could not be attached.";
    editorError.hidden = false;
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    answerInput.readOnly = false;
    attachButton.textContent = "Attach image";
    answerInput.focus();
  }
}

attachButton.addEventListener("click", () => imageInput.click());
imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  imageInput.value = "";
  if (file && !attachButton.disabled) attachImage(file, "Attached image");
});
previewButton.addEventListener("click", () => setPreview(answerPreview.hidden));
categoryInput.addEventListener("change", updateEditorFields);
sectionInput.addEventListener("input", updateSubtopicOptions);
answerInput.addEventListener("input", () => {
  if (!answerPreview.hidden) refreshPreview();
});
answerInput.addEventListener("paste", (event) => {
  const clipboard = event.clipboardData;
  if (!clipboard) return;
  const image = [...clipboard.files].find((file) => file.type.startsWith("image/"));
  if (image && !attachButton.disabled) {
    event.preventDefault();
    attachImage(image, "Screenshot");
    return;
  }

  const plainText = clipboard.getData("text/plain");
  const richText = clipboard.getData("text/html");
  let pastedMarkdown = clipboard.getData("text/markdown");
  if (!pastedMarkdown && richText) {
    try {
      pastedMarkdown = convertClipboardHtml(richText, plainText);
    } catch {
      return;
    }
  }
  if (!pastedMarkdown || pastedMarkdown === plainText) return;

  event.preventDefault();
  insertEditorText(pastedMarkdown);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  const data = new FormData(form);
  const section = data.get("section").trim();
  const subtopic = subtopicInput.value.trim();
  const category = data.get("category");
  const question = data.get("question").trim();
  const answer = answerInput.value;
  const url = data.get("url")?.trim() ?? "";
  if (!question || !section || (!answer.trim() && !url)) {
    editorError.textContent = "Enter a title, a topic, and content or a blog URL.";
    editorError.hidden = false;
    return;
  }
  if (url && !validBlogUrl(url)) {
    editorError.textContent = "Enter an http or https link.";
    editorError.hidden = false;
    return;
  }
  const tags = data.get("tags").split(",").map((tag) => tag.trim()).filter(Boolean);
  const id = editedId;
  const formControls = [...form.elements].filter((control) => "disabled" in control && !control.disabled);
  formControls.forEach((control) => { control.disabled = true; });
  saveButton.textContent = "Saving…";
  editorError.hidden = true;
  try {
    library = await requestLibrary("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, section, subtopic, category, question, answer, tags, url }),
    });
    editor.close();
    search.value = "";
    selectSection(library.entry.section, library.entry.category, library.entry.subtopic ?? "");
    document.querySelector(`[aria-controls="answer-${library.entry.id}"]`)?.focus();
    announce(id ? "Entry updated." : "Entry added.");
  } catch (error) {
    editorError.textContent = error.message;
    editorError.hidden = false;
  } finally {
    formControls.forEach((control) => { control.disabled = false; });
    saveButton.textContent = "Save entry";
  }
});

async function requestLibrary(endpoint, options) {
  let response;
  try {
    response = await fetch(endpoint, options);
  } catch {
    throw new Error("Could not reach the PrepShelf server. Start node server.js and try again.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function openTopicEditor(parent = null) {
  topicParent = parent;
  topicForm.reset();
  topicError.hidden = true;
  document.querySelector("#topic-editor-title").textContent = parent ? `Add subtopic to ${parent}` : "Add topic";
  document.querySelector("#topic-name-label").textContent = parent ? "Subtopic name" : "Topic name";
  saveTopic.textContent = parent ? "Create subtopic" : "Create topic";
  topicEditor.showModal();
}

addTopic.addEventListener("click", () => openTopicEditor());
addSubtopic.addEventListener("click", () => openTopicEditor(activeSection));
cancelTopic.addEventListener("click", () => topicEditor.close());
topicEditor.addEventListener("cancel", (event) => {
  if (saveTopic.disabled) event.preventDefault();
});
topicForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveTopic.disabled) return;
  const name = topicName.value.trim();
  const isSubtopic = topicParent !== null;
  if (!name) {
    topicError.textContent = isSubtopic ? "Enter a subtopic name." : "Enter a topic name.";
    topicError.hidden = false;
    topicName.focus();
    return;
  }
  saveTopic.disabled = true;
  cancelTopic.disabled = true;
  topicName.readOnly = true;
  topicError.hidden = true;
  try {
    library = await requestLibrary(isSubtopic ? "/api/subtopics" : "/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, topic: topicParent }),
    });
    topicEditor.close();
    search.value = "";
    selectSection(library.topic, null, library.subtopic ?? null);
    (isSubtopic ? subtopicFilters : navigation).querySelector('[aria-pressed="true"]')?.focus();
    announce(isSubtopic ? "Subtopic created." : "Topic created.");
  } catch (error) {
    topicError.textContent = error.message;
    topicError.hidden = false;
    topicName.focus();
  } finally {
    saveTopic.disabled = false;
    cancelTopic.disabled = false;
    topicName.readOnly = false;
  }
});

function downloadSection(section, filename, entries) {
  const url = URL.createObjectURL(new Blob([formatSection(section, entries)], { type: "text/plain;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function offerLegacyExport(container) {
  if (!legacy?.questions?.length) return;
  const topics = new Map();
  for (const entry of legacy.questions) {
    if (!topics.has(entry.section)) topics.set(entry.section, []);
    topics.get(entry.section).push(entry);
  }
  const download = element("div", "legacy-download");
  download.append(element("p", "", "Download any section from your previous browser library as a text file."));
  const filenames = new Set();
  for (const [section, entries] of topics) {
    const base = sectionSlug(section);
    let filename = `${base}.txt`;
    for (let suffix = 2; filenames.has(filename); suffix++) filename = `${base}-${suffix}.txt`;
    filenames.add(filename);
    download.append(button("secondary", section, () => downloadSection(section, filename, entries)));
  }
  container.append(download);
}

async function loadQuestions() {
  if (location.protocol === "file:") {
    const setup = element("div", "empty");
    setup.append(element("p", "", "Start PrepShelf with node server.js to read and save question files."));
    const link = element("a", "", "Open local PrepShelf");
    link.href = "http://127.0.0.1:8787";
    setup.append(link);
    offerLegacyExport(setup);
    results.replaceChildren(setup);
    return;
  }
  try {
    library = await requestLibrary("/api/questions");
    addQuestion.disabled = false;
    addTopic.disabled = false;
    search.disabled = false;
    render();
  } catch (error) {
    results.replaceChildren(element("p", "empty", error.message));
  }
}

categoryInput.replaceChildren(...questionCategories.map((category) => new Option(category, category)));
search.disabled = true;
search.addEventListener("input", () => {
  randomQuestionId = null;
  renderQuestions();
});
randomButton.addEventListener("click", () => renderQuestions(true));
showAllButton.addEventListener("click", () => {
  randomQuestionId = null;
  renderQuestions();
  randomButton.focus();
});
addQuestion.addEventListener("click", () => openEditor());
document.querySelector("#close-editor").addEventListener("click", () => editor.close());
document.querySelector("#cancel-editor").addEventListener("click", () => editor.close());
editor.addEventListener("cancel", (event) => {
  if (saveButton.disabled) event.preventDefault();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
loadQuestions();
