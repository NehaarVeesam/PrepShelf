"use strict";

const navigation = document.querySelector("#sections");
const search = document.querySelector("#search");
const searchScope = document.querySelector("#search-scope");
const searchLocations = document.querySelector("#search-locations");
const locationList = document.querySelector("#location-list");
const topicOutline = document.querySelector("#topic-outline");
const subtopicFilters = document.querySelector("#subtopic-filters");
const addSubtopic = document.querySelector("#add-subtopic");
const categoryFilters = document.querySelector("#category-filters");
const tagFilters = document.querySelector("#tag-filters");
const results = document.querySelector("#questions");
const sectionTitle = document.querySelector("#section-title");
const topicLocation = document.querySelector("#topic-location");
const resultCount = document.querySelector("#result-count");
const randomButton = document.querySelector("#random-question");
const showAllButton = document.querySelector("#show-all");
const editor = document.querySelector("#editor");
const form = document.querySelector("#question-form");
const answerInput = document.querySelector("#answer-input");
const addCode = document.querySelector("#add-code");
const codeEditor = document.querySelector("#code-editor");
const codeForm = document.querySelector("#code-form");
const attachButton = document.querySelector("#attach-image");
const imageInput = document.querySelector("#image-file");
const previewButton = document.querySelector("#toggle-preview");
const answerPreview = document.querySelector("#answer-preview");
const editorError = document.querySelector("#editor-error");
const notice = document.querySelector("#notice");
const addQuestion = document.querySelector("#add-question");
const addTopic = document.querySelector("#add-topic");
const addFolder = document.querySelector("#add-folder");
const editTopic = document.querySelector("#edit-topic");
const deleteTopic = document.querySelector("#delete-topic");
const topicEditor = document.querySelector("#topic-editor");
const topicForm = document.querySelector("#topic-form");
const topicName = topicForm.elements.topicName;
const topicFolder = topicForm.elements.folder;
const topicConfirmation = document.querySelector("#topic-confirmation");
const topicError = document.querySelector("#topic-error");
const cancelTopic = document.querySelector("#cancel-topic");
const saveTopic = document.querySelector("#save-topic");
const sectionInput = form.elements.section;
const sectionFolder = form.elements.sectionFolder;
const subtopicInput = form.elements.subtopic;
const saveButton = document.querySelector("#save-question");
const categoryInput = form.elements.category;
const blogUrlInput = form.elements.url;
const allQuestions = Symbol("all entries");
const savedQuestions = Symbol("saved questions");
const topicsView = Symbol("topics");
const definitionCategory = "Definitions";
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
let library = { questions: [], topics: [], folders: [] };
let saved = [];
let legacy;
try {
  legacy = JSON.parse(localStorage.getItem("i-hub-library-v1"));
  saved = JSON.parse(localStorage.getItem(bookmarkKey)) ?? legacy?.saved ?? [];
} catch {}
let activeSection = allQuestions;
let activeSubtopic = null;
let activeCategory = null;
let topicAction;
let preferredFolder = "";
let codeSelection;
let randomQuestionId = null;
const openFolders = new Set();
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

function getTopic(id = activeSection) {
  return library.topics.find((topic) => topic.id === id);
}

function findTopicByName(name, folder) {
  const normalized = name.trim().toLowerCase();
  return library.topics.find((topic) => topic.folder === folder && topic.name.toLowerCase() === normalized);
}

function folderLabel(folder) {
  return folder ? folder.replaceAll("/", " / ") : "Library root";
}

function setFolderOptions(select, folder) {
  select.replaceChildren(...["", ...library.folders].map((path) => new Option(folderLabel(path), path)));
  select.value = folder;
}

function sectionQuestions() {
  if (activeSection === allQuestions) return library.questions;
  if (activeSection === savedQuestions) {
    return library.questions.filter((question) => saved.includes(question.id));
  }
  return library.questions.filter((question) => question.topicId === activeSection);
}

function countEntries(questions) {
  return questions.filter((entry) => entry.category !== definitionCategory).length;
}

function renderSections() {
  function topicButton(section, label, count) {
    const item = button("section-button", undefined, () => {
      selectSection(section);
      navigation.querySelector('.section-button[aria-pressed="true"]')?.focus();
    });
    if (section === savedQuestions) item.classList.add("saved-section");
    item.setAttribute("aria-pressed", String(section === activeSection));
    item.append(element("span", "", label), element("span", "section-count", count));
    return item;
  }

  const root = [topicButton(allQuestions, "All entries", countEntries(library.questions))];
  const branches = new Map();
  for (const folder of library.folders) {
    const separator = folder.lastIndexOf("/");
    const parent = separator < 0 ? "" : folder.slice(0, separator);
    const details = element("details", "folder");
    details.open = openFolders.has(folder);
    details.dataset.folder = folder;
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) openFolders.add(folder);
      else openFolders.delete(folder);
    });
    const label = element("summary", "", folder.slice(separator + 1));
    label.addEventListener("click", () => { preferredFolder = folder; });
    const children = element("div", "folder-children");
    details.append(label, children);
    branches.set(folder, children);
    if (parent) branches.get(parent).append(details);
    else root.push(details);
  }
  for (const { id, name, folder } of library.topics) {
    const item = topicButton(id, name, countEntries(library.questions.filter((question) => question.topicId === id)));
    if (folder) branches.get(folder).append(item);
    else root.push(item);
  }
  for (const branch of branches.values()) {
    if (!branch.childElementCount) branch.append(element("p", "folder-empty", "Empty folder"));
  }
  root.push(topicButton(savedQuestions, "Saved for review", countEntries(library.questions.filter((question) => saved.includes(question.id)))));
  navigation.replaceChildren(...root);
}

function revealFolder(folder) {
  while (folder) {
    openFolders.add(folder);
    folder = folder.slice(0, Math.max(0, folder.lastIndexOf("/")));
  }
}

function renderSubtopics(questions) {
  topicOutline.hidden = typeof activeSection !== "string";
  const names = getTopic()?.subtopics ?? [];
  subtopicFilters.hidden = names.length === 0 || activeCategory === topicsView;
  if (subtopicFilters.hidden) return;

  const choices = [[null, "Whole topic"], ["", "Main topic only"], ...names.map((name) => [name, name])];
  subtopicFilters.replaceChildren(...choices.map(([value, label], index) => {
    const entries = value === null ? questions : questions.filter((entry) => (entry.subtopic ?? "") === value);
    const item = button("category-button", undefined, () => {
      activeSubtopic = value;
      randomQuestionId = null;
      renderQuestions();
      subtopicFilters.children[index]?.focus();
    });
    item.setAttribute("aria-pressed", String(value === activeSubtopic));
    item.append(element("span", "", label), element("span", "section-count", countEntries(entries)));
    return item;
  }));
}

function renderCategories(questions) {
  categoryFilters.hidden = typeof activeSection !== "string";
  if (categoryFilters.hidden) return;

  categoryFilters.replaceChildren(...[null, topicsView, ...questionCategories].map((category, index) => {
    const item = button("category-button", undefined, () => {
      activeCategory = category;
      randomQuestionId = null;
      renderQuestions();
      categoryFilters.children[index]?.focus();
    });
    item.setAttribute("aria-pressed", String(category === activeCategory));
    item.append(element("span", "", category === topicsView ? "Topics" : category ?? "All"));
    if (category !== topicsView && category !== definitionCategory) {
      const entries = category ? questions.filter((question) => question.category === category) : questions;
      item.append(element("span", "section-count", countEntries(entries)));
    }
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

function questionCard(question, grouped = false, acrossLibrary = false) {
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
  actions.append(bookmark);
  if (!library.readOnly) {
    const edit = button("icon-button", "✎", () => openEditor(question));
    edit.setAttribute("aria-label", "Edit entry");
    edit.title = "Edit entry";
    actions.append(edit);
  }
  header.append(heading, actions);
  const meta = element("div", "card-meta");
  if (acrossLibrary || typeof activeSection === "symbol") {
    const folder = getTopic(question.topicId)?.folder;
    const label = folder ? `${folderLabel(folder)} / ${question.section}` : question.section;
    meta.append(element("span", "card-section", label));
  }
  if ((acrossLibrary || activeSubtopic === null) && question.subtopic) {
    meta.append(element("span", "card-subtopic", question.subtopic));
  }
  if (acrossLibrary || (!grouped && !activeCategory)) {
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

function containsSearchTerms(terms, ...parts) {
  const text = parts.join(" ").toLowerCase();
  return terms.every((term) => text.includes(term));
}

function renderSearchLocations(terms) {
  const matches = [];
  if (terms.length) {
    for (const folder of library.folders) {
      if (!containsSearchTerms(terms, folderLabel(folder))) continue;
      const link = button("location-result", undefined, () => {
        preferredFolder = folder;
        revealFolder(folder);
        renderSections();
        [...navigation.querySelectorAll(".folder")].find((node) => node.dataset.folder === folder)
          ?.firstElementChild.focus();
      });
      link.append(element("span", "", folderLabel(folder)), element("span", "location-detail", "Folder"));
      matches.push(link);
    }
    for (const topic of library.topics) {
      if (!containsSearchTerms(terms, topic.name, folderLabel(topic.folder))) continue;
      const link = button("location-result", undefined, () => {
        search.value = "";
        selectSection(topic.id);
        navigation.querySelector('.section-button[aria-pressed="true"]')?.focus();
      });
      link.append(element("span", "", topic.name), element("span", "location-detail", folderLabel(topic.folder)));
      matches.push(link);
    }
  }
  locationList.replaceChildren(...matches);
  searchLocations.hidden = matches.length === 0;
  return matches.length;
}

function matchingEntries(entries, terms) {
  const tags = [...selectedTags];
  const matches = entries.filter((question) => tags.every((tag) => question.tags.includes(tag)));
  if (!terms.length) return matches;

  const ranked = [];
  for (const question of matches) {
    const { question: title, answer, section, topicId, subtopic, category, url } = question;
    const folder = getTopic(topicId)?.folder;
    if (!containsSearchTerms(terms, title, answer, section, folder, subtopic, category, url, ...question.tags)) continue;
    const rank = containsSearchTerms(terms, title) ? 2 : Number(containsSearchTerms(terms, title, ...question.tags));
    ranked.push({ question, rank });
  }
  return ranked.sort((a, b) => b.rank - a.rank).map(({ question }) => question);
}

function renderTopicsView(terms) {
  const subtopics = getTopic()?.subtopics ?? [];
  const matches = subtopics.filter((name) => containsSearchTerms(terms, name));
  if (!matches.length) {
    const message = subtopics.length ? "No subtopics match your search." : "No subtopics yet.";
    results.replaceChildren(element("p", "empty", message));
    return;
  }
  const list = element("div", "location-list");
  for (const name of matches) {
    list.append(button("location-result", name, () => {
      search.value = "";
      selectSection(activeSection, null, name);
      subtopicFilters.querySelector('[aria-pressed="true"]')?.focus();
    }));
  }
  results.replaceChildren(list);
}

function renderQuestions(pickRandom = false) {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const acrossLibrary = terms.length > 0 && searchScope.value === "library";
  sectionTitle.textContent = acrossLibrary ? "Search results" : activeSection === allQuestions ? "All entries"
    : activeSection === savedQuestions ? "Saved for review" : getTopic()?.name;
  const folder = getTopic()?.folder;
  topicLocation.hidden = !folder || acrossLibrary;
  topicLocation.textContent = folder ? folderLabel(folder) : "";
  addQuestion.hidden = library.readOnly || acrossLibrary;
  const allTopicQuestions = sectionQuestions();
  const topicQuestions = activeSubtopic === null ? allTopicQuestions
    : allTopicQuestions.filter((question) => (question.subtopic ?? "") === activeSubtopic);
  if (acrossLibrary) {
    topicOutline.hidden = true;
    categoryFilters.hidden = true;
  } else {
    renderSubtopics(allTopicQuestions);
    renderCategories(topicQuestions);
  }
  if (!acrossLibrary && activeCategory === topicsView) {
    renderSearchLocations([]);
    tagFilters.replaceChildren();
    resultCount.textContent = "";
    randomButton.hidden = true;
    showAllButton.hidden = true;
    renderTopicsView(terms);
    return;
  }
  const filteredTopic = activeCategory ? topicQuestions.filter((question) => question.category === activeCategory) : topicQuestions;
  const entries = acrossLibrary ? library.questions : filteredTopic;
  const tags = [...new Set(entries.flatMap((question) => question.tags))].sort((a, b) => a.localeCompare(b));
  for (const tag of selectedTags) {
    if (!tags.includes(tag)) selectedTags.delete(tag);
  }
  tagFilters.replaceChildren(...tags.map(tagButton));

  const matching = matchingEntries(entries, terms);
  const practice = matching.filter((question) =>
    question.category === defaultCategory || question.category === "Scenario-Based Questions");
  if (pickRandom && practice.length) {
    const choices = practice.length === 1 ? practice : practice.filter((question) => question.id !== randomQuestionId);
    randomQuestionId = choices[Math.floor(Math.random() * choices.length)].id;
    openAnswers.delete(randomQuestionId);
  }
  const randomQuestion = practice.find((question) => question.id === randomQuestionId);
  if (!randomQuestion) randomQuestionId = null;
  randomButton.hidden = !acrossLibrary && (activeCategory === definitionCategory || activeCategory === blogCategory);
  randomButton.disabled = practice.length === 0;
  randomButton.textContent = randomQuestion && practice.length > 1 ? "Pick another" : "Random question";
  showAllButton.hidden = !randomQuestion;
  const locations = renderSearchLocations(acrossLibrary && !randomQuestion ? terms : []);
  const count = countEntries(matching);
  const definitionMatchesOnly = matching.length > 0 && count === 0;
  const hideEntryCount = (!acrossLibrary && activeCategory === definitionCategory) || definitionMatchesOnly;
  const entryCount = hideEntryCount ? "" : count === 1 ? "1 entry" : `${count} entries`;
  const locationCount = locations ? `${locations} folder or topic ${locations === 1 ? "match" : "matches"}` : "";
  resultCount.textContent = randomQuestion
    ? (practice.length > 1 ? `1 of ${practice.length} questions` : "1 question")
    : [locationCount, entryCount].filter(Boolean).join(" · ");
  const visible = randomQuestion ? [randomQuestion] : matching;
  if (typeof activeSection === "string" && !terms.length && !activeCategory && !randomQuestion) {
    renderQuestionGroups(visible);
  } else {
    results.replaceChildren(...visible.map((question) => questionCard(question, false, acrossLibrary)));
  }
  if (pickRandom) results.querySelector(".question-toggle")?.focus();
  if (matching.length || locations) return;

  const empty = element("div", "empty");
  if (terms.length || selectedTags.size) {
    const clear = button("secondary", "Clear filters", () => {
      search.value = "";
      selectedTags.clear();
      renderQuestions();
      search.focus();
    });
    const message = acrossLibrary ? "No folders, topics, or entries match your search." : "No entries match your search and tags.";
    empty.append(element("p", "", message), clear);
  } else {
    if (activeSection === savedQuestions) {
      empty.append(element("p", "", "Use the star on any entry to save it for review."));
    } else {
      empty.append(element("p", "", activeCategory ? `No entries in ${activeCategory} yet.` : "There are no entries here yet."));
      if (!library.readOnly) empty.append(button("secondary", "Add entry", () => openEditor()));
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
  searchScope.options[1].disabled = section === allQuestions;
  searchScope.value = section === allQuestions ? "library" : "current";
  activeSubtopic = subtopic;
  activeCategory = category;
  randomQuestionId = null;
  selectedTags.clear();
  if (typeof section === "string") {
    preferredFolder = getTopic(section)?.folder ?? "";
    revealFolder(preferredFolder);
  }
  render();
}

function openEditor(question) {
  editedId = question?.id ?? null;
  form.reset();
  setPreview(false);
  editorError.hidden = true;
  document.querySelector("#editor-title").textContent = question ? "Edit entry" : "Add entry";
  const topic = question ? getTopic(question.topicId) : getTopic();
  setFolderOptions(sectionFolder, topic?.folder ?? preferredFolder);
  form.elements.question.value = question?.question ?? "";
  answerInput.value = question?.answer ?? "";
  sectionInput.value = topic?.name ?? "";
  subtopicInput.value = question ? question.subtopic ?? "" : activeSubtopic ?? "";
  updateTopicOptions();
  categoryInput.value = question?.category ?? (activeCategory === topicsView ? defaultCategory : activeCategory ?? defaultCategory);
  blogUrlInput.value = question?.url ?? "";
  form.elements.tags.value = question?.tags.join(", ") ?? "";
  updateEditorFields();
  editor.showModal();
}

function updateTopicOptions() {
  const names = library.topics.filter((topic) => topic.folder === sectionFolder.value).map((topic) => topic.name);
  document.querySelector("#section-options").replaceChildren(...names.map((name) => new Option(name, name)));
  updateSubtopicOptions();
}

function updateSubtopicOptions() {
  const names = findTopicByName(sectionInput.value, sectionFolder.value)?.subtopics ?? [];
  document.querySelector("#subtopic-options").replaceChildren(...names.map((name) => new Option(name, name)));
}

function updateEditorFields() {
  const isBlog = categoryInput.value === blogCategory;
  const isDefinition = categoryInput.value === definitionCategory;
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

function insertEditorBlock(text, start = answerInput.selectionStart, end = answerInput.selectionEnd) {
  const before = start === 0 || answerInput.value.slice(0, start).endsWith("\n\n") ? "" : "\n\n";
  const after = end === answerInput.value.length || answerInput.value.slice(end).startsWith("\n\n") ? "" : "\n\n";
  insertEditorText(before + text + after, start, end);
}

function fencedBlock(text, language = "") {
  let length = 3;
  for (const run of text.matchAll(/`{3,}/g)) length = Math.max(length, run[0].length + 1);
  const fence = "`".repeat(length);
  return fence + language + "\n" + text + (text.endsWith("\n") ? "" : "\n") + fence;
}

function formatPastedDiagrams(text) {
  const output = [];
  let paragraph = [];
  let fence = "";
  let changed = false;
  const connector = /^[ \t\u00a0|+vV^<>/\\=._\u2500-\u257f-]+$/u;
  const flush = () => {
    if (!paragraph.length) return;
    const block = paragraph.join("\n");
    const connectorCount = paragraph.filter((line) =>
      connector.test(line) && /[|+vV^<>\u2500-\u257f]/u.test(line)).length;
    const hasAlignment = paragraph.some((line) => /^[ \t\u00a0]+\S|\S(?:[ \u00a0]{2,}|\t+)\S/.test(line));
    if (connectorCount >= 2 && connectorCount < paragraph.length && hasAlignment) {
      output.push(fencedBlock(block.replaceAll("\u00a0", " ")));
      changed = true;
    } else {
      output.push(block);
    }
    paragraph = [];
  };

  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      output.push(line);
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
    } else if (marker) {
      flush();
      fence = marker[1];
      output.push(line);
    } else if (!line.trim() || /^ {0,3}#{1,6}[ \t]/.test(line)) {
      flush();
      output.push(line);
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return changed ? output.join("\n") : "";
}

addCode.addEventListener("click", () => {
  codeSelection = { start: answerInput.selectionStart, end: answerInput.selectionEnd };
  codeForm.elements.format.value = "python";
  codeForm.elements.code.value = answerInput.value.slice(codeSelection.start, codeSelection.end);
  codeEditor.showModal();
});
document.querySelector("#cancel-code").addEventListener("click", () => codeEditor.close());
codeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = codeForm.elements.code.value;
  if (!code.trim()) {
    codeForm.elements.code.focus();
    return;
  }
  const block = fencedBlock(code, codeForm.elements.format.value);
  codeEditor.close();
  insertEditorBlock(block, codeSelection.start, codeSelection.end);
  answerInput.focus();
});

async function attachImage(file, altText) {
  const start = answerInput.selectionStart;
  const end = answerInput.selectionEnd;
  const closeButton = document.querySelector("#close-editor");
  const cancelButton = document.querySelector("#cancel-editor");
  const controls = [attachButton, addCode, saveButton, closeButton, cancelButton];
  controls.forEach((control) => { control.disabled = true; });
  answerInput.readOnly = true;
  editorError.hidden = true;
  attachButton.textContent = "Attaching…";
  try {
    const response = await fetch("/api/images", { method: "POST", headers: { "Content-Type": file.type }, body: file });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    insertEditorBlock("![" + altText + "](" + data.url + ")", start, end);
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
sectionFolder.addEventListener("change", updateTopicOptions);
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
  const diagram = formatPastedDiagrams(pastedMarkdown || plainText);
  if (diagram) {
    event.preventDefault();
    insertEditorBlock(diagram);
    return;
  }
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
  const folder = sectionFolder.value;
  const topicId = findTopicByName(section, folder)?.id;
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
      body: JSON.stringify({ id, topicId, section, folder, subtopic, category, question, answer, tags, url }),
    });
    editor.close();
    search.value = "";
    selectSection(library.entry.topicId, library.entry.category, library.entry.subtopic ?? "");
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

const libraryActions = {
  topic: { title: "Add topic", field: "Topic name", submit: "Create topic", endpoint: "/api/topics", notice: "Topic created." },
  folder: { title: "Add folder", field: "Folder name", submit: "Create folder", endpoint: "/api/folders", notice: "Folder created." },
  subtopic: { title: "Add subtopic", field: "Subtopic name", submit: "Create subtopic", endpoint: "/api/subtopics", notice: "Subtopic created." },
  edit: { title: "Edit topic", field: "Topic name", submit: "Save changes", endpoint: "/api/topics/update", notice: "Topic updated." },
  delete: { title: "Delete topic", submit: "Delete topic", endpoint: "/api/topics", method: "DELETE", notice: "Topic deleted." },
};

function openTopicEditor(action) {
  topicAction = action;
  const settings = libraryActions[action];
  const editing = action === "edit";
  const deleting = action === "delete";
  const subtopic = action === "subtopic";
  const topic = getTopic();
  topicForm.reset();
  topicError.hidden = true;
  document.querySelector("#topic-editor-title").textContent = subtopic ? `Add subtopic to ${topic.name}` : settings.title;
  document.querySelector("#topic-name-label").textContent = settings.field ?? "";
  document.querySelector("#topic-name-field").hidden = deleting;
  document.querySelector("#topic-folder-field").hidden = subtopic || deleting;
  document.querySelector("#topic-folder-label").textContent = action === "folder" ? "Parent folder" : "Folder";
  topicName.disabled = deleting;
  topicName.value = editing ? topic.name : "";
  topicFolder.disabled = subtopic || deleting;
  setFolderOptions(topicFolder, editing ? topic.folder : preferredFolder);
  topicConfirmation.hidden = !deleting;
  topicConfirmation.textContent = "";
  if (deleting) {
    const count = sectionQuestions().length;
    const entries = count === 1 ? "1 entry" : `${count} entries`;
    topicConfirmation.textContent = `Delete “${topic.name}” from ${folderLabel(topic.folder)}? This will remove the topic and its ${entries}.`;
  }
  saveTopic.textContent = settings.submit;
  topicEditor.showModal();
  if (deleting) cancelTopic.focus();
}

addTopic.addEventListener("click", () => openTopicEditor("topic"));
addFolder.addEventListener("click", () => openTopicEditor("folder"));
addSubtopic.addEventListener("click", () => openTopicEditor("subtopic"));
editTopic.addEventListener("click", () => openTopicEditor("edit"));
deleteTopic.addEventListener("click", () => openTopicEditor("delete"));
cancelTopic.addEventListener("click", () => topicEditor.close());
topicEditor.addEventListener("cancel", (event) => {
  if (saveTopic.disabled) event.preventDefault();
});
topicForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveTopic.disabled) return;
  const action = topicAction;
  const settings = libraryActions[action];
  const name = topicName.value.trim();
  const folder = topicFolder.value;
  const subtopic = action === "subtopic";
  const editing = action === "edit";
  const deleting = action === "delete";
  const topicId = subtopic || editing || deleting ? activeSection : undefined;
  saveTopic.disabled = true;
  cancelTopic.disabled = true;
  topicName.readOnly = true;
  topicFolder.disabled = true;
  topicError.hidden = true;
  try {
    library = await requestLibrary(settings.endpoint, {
      method: settings.method ?? "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, topicId, folder }),
    });
    topicEditor.close();
    if (action === "folder" || editing) {
      if (editing) activeSection = library.topicId;
      preferredFolder = editing ? getTopic().folder : library.folder;
      revealFolder(preferredFolder);
      render();
      if (editing) editTopic.focus();
      else [...navigation.querySelectorAll(".folder")].find((node) => node.dataset.folder === preferredFolder)
        ?.firstElementChild.focus();
    } else {
      search.value = "";
      selectSection(deleting ? allQuestions : library.topicId, null, library.subtopic ?? null);
      (subtopic ? subtopicFilters : navigation).querySelector('[aria-pressed="true"]')?.focus();
    }
    announce(settings.notice);
  } catch (error) {
    topicError.textContent = error.message;
    topicError.hidden = false;
  } finally {
    saveTopic.disabled = false;
    cancelTopic.disabled = false;
    topicName.readOnly = false;
    topicFolder.disabled = subtopic || deleting;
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
    addFolder.disabled = false;
    for (const control of [addTopic, addFolder, addSubtopic, editTopic, deleteTopic]) {
      control.hidden = library.readOnly;
    }
    search.disabled = false;
    searchScope.disabled = false;
    render();
  } catch (error) {
    results.replaceChildren(element("p", "empty", error.message));
  }
}

categoryInput.replaceChildren(...questionCategories.map((category) => new Option(category, category)));
search.disabled = true;
searchScope.disabled = true;
search.addEventListener("input", () => {
  randomQuestionId = null;
  renderQuestions();
});
searchScope.addEventListener("change", () => {
  randomQuestionId = null;
  selectedTags.clear();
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
