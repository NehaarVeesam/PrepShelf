"use strict";

const navigation = document.querySelector("#sections");
const search = document.querySelector("#search");
const tagFilters = document.querySelector("#tag-filters");
const results = document.querySelector("#questions");
const sectionTitle = document.querySelector("#section-title");
const resultCount = document.querySelector("#result-count");
const randomButton = document.querySelector("#random-question");
const showAllButton = document.querySelector("#show-all");
const editor = document.querySelector("#editor");
const form = document.querySelector("#question-form");
const editorError = document.querySelector("#editor-error");
const notice = document.querySelector("#notice");
const addQuestion = document.querySelector("#add-question");
const saveButton = document.querySelector("#save-question");
const themeToggle = document.querySelector("#theme-toggle");
const allQuestions = Symbol("all questions");
const savedQuestions = Symbol("saved questions");
const bookmarkKey = "i-hub-bookmarks";
let library = { questions: [], sections: [] };
let saved = [];
let legacy;
try {
  legacy = JSON.parse(localStorage.getItem("i-hub-library-v1"));
  saved = JSON.parse(localStorage.getItem(bookmarkKey)) ?? legacy?.saved ?? [];
} catch {}
let activeSection = allQuestions;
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
    [allQuestions, "All questions", library.questions.length],
    ...sections().map((section) => [
      section, section, library.questions.filter((question) => question.section === section).length,
    ]),
    [savedQuestions, "Saved for review", library.questions.filter((question) => saved.includes(question.id)).length],
  ];

  navigation.replaceChildren(...items.map(([section, label, count], index) => {
    const item = button("section-button", undefined, () => {
      activeSection = section;
      randomQuestionId = null;
      selectedTags.clear();
      render();
      navigation.children[index]?.focus();
    });
    if (section === savedQuestions) item.classList.add("saved-section");
    item.setAttribute("aria-pressed", String(section === activeSection));
    item.append(element("span", "", label), element("span", "section-count", count));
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

function questionCard(question) {
  const card = element("article", "question-card");
  const header = element("div", "card-header");
  const heading = element("h3", "card-title");
  const indicator = element("span", "indicator");
  const answer = element("div", "answer", question.answer);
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
  }

  indicator.setAttribute("aria-hidden", "true");
  answer.id = `answer-${question.id}`;
  toggle.setAttribute("aria-controls", answer.id);
  toggle.append(indicator, element("span", "", question.question));
  updateAnswer();
  heading.append(toggle);

  const actions = element("div", "card-actions");
  const edit = button("icon-button", "✎", () => openEditor(question));
  edit.setAttribute("aria-label", "Edit question");
  edit.title = "Edit question";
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

function renderQuestions(pickRandom = false) {
  sectionTitle.textContent = activeSection === allQuestions ? "All questions"
    : activeSection === savedQuestions ? "Saved for review" : activeSection;
  const inSection = sectionQuestions();
  const tags = [...new Set(inSection.flatMap((question) => question.tags))].sort((a, b) => a.localeCompare(b));
  for (const tag of selectedTags) {
    if (!tags.includes(tag)) selectedTags.delete(tag);
  }
  tagFilters.replaceChildren(...tags.map(tagButton));

  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = inSection.filter((question) => {
    const searchable = [question.question, question.answer, question.section, ...question.tags].join(" ").toLowerCase();
    return terms.every((term) => searchable.includes(term))
      && [...selectedTags].every((tag) => question.tags.includes(tag));
  });
  if (pickRandom && matching.length) {
    const choices = matching.length === 1 ? matching : matching.filter((question) => question.id !== randomQuestionId);
    randomQuestionId = choices[Math.floor(Math.random() * choices.length)].id;
    openAnswers.delete(randomQuestionId);
  }
  const randomQuestion = matching.find((question) => question.id === randomQuestionId);
  if (!randomQuestion) randomQuestionId = null;
  randomButton.disabled = matching.length === 0;
  randomButton.textContent = randomQuestion && matching.length > 1 ? "Pick another" : "Random question";
  showAllButton.hidden = !randomQuestion;
  const countLabel = `${matching.length} ${matching.length === 1 ? "question" : "questions"}`;
  resultCount.textContent = randomQuestion && matching.length > 1 ? `1 of ${countLabel}` : countLabel;
  const visible = randomQuestion ? [randomQuestion] : matching;
  results.replaceChildren(...visible.map(questionCard));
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
    empty.append(element("p", "", "No questions match your search and tags."), clear);
  } else {
    empty.append(element("p", "", activeSection === savedQuestions
      ? "Use the star on any question to save it for review."
      : "This section is empty. Add a question to start."));
  }
  results.append(empty);
}

function render() {
  renderSections();
  renderQuestions();
}

function openEditor(question) {
  editedId = question?.id ?? null;
  form.reset();
  editorError.hidden = true;
  document.querySelector("#editor-title").textContent = question ? "Edit question" : "Add question";
  const options = document.querySelector("#section-options");
  options.replaceChildren(...sections().map((section) => {
    const option = element("option");
    option.value = section;
    return option;
  }));
  form.elements.question.value = question?.question ?? "";
  form.elements.answer.value = question?.answer ?? "";
  form.elements.section.value = question?.section ?? (typeof activeSection === "string" ? activeSection : "");
  form.elements.tags.value = question?.tags.join(", ") ?? "";
  editor.showModal();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saveButton.disabled) return;
  const data = new FormData(form);
  const section = data.get("section").trim();
  const question = data.get("question").trim();
  const answer = data.get("answer").trim();
  if (!question || !answer || !section) {
    editorError.textContent = "Enter a question, an answer, and a section.";
    editorError.hidden = false;
    return;
  }
  const tags = data.get("tags").split(",").map((tag) => tag.trim()).filter(Boolean);
  const id = editedId;
  const formControls = [...form.elements].filter((control) => "disabled" in control);
  formControls.forEach((control) => { control.disabled = true; });
  saveButton.textContent = "Saving…";
  editorError.hidden = true;
  try {
    library = await requestQuestions({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, section, question, answer, tags }),
    });
    editor.close();
    activeSection = library.entry.section;
    randomQuestionId = null;
    search.value = "";
    selectedTags.clear();
    render();
    document.querySelector(`[aria-controls="answer-${library.entry.id}"]`)?.focus();
    announce(id ? "Question updated." : "Question added.");
  } catch (error) {
    editorError.textContent = error.message;
    editorError.hidden = false;
  } finally {
    formControls.forEach((control) => { control.disabled = false; });
    saveButton.textContent = "Save question";
  }
});

async function requestQuestions(options) {
  let response;
  try {
    response = await fetch("/api/questions", options);
  } catch {
    throw new Error("Could not reach the PrepShelf server. Start node server.js and try again.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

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
    library = await requestQuestions();
    addQuestion.disabled = false;
    search.disabled = false;
    render();
  } catch (error) {
    results.replaceChildren(element("p", "empty", error.message));
  }
}

function updateTheme() {
  const dark = document.documentElement.dataset.theme !== "light";
  themeToggle.textContent = dark ? "☀ Light mode" : "☾ Dark mode";
  themeToggle.setAttribute("aria-pressed", String(dark));
}

themeToggle.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("i-hub-theme", theme); } catch {}
  updateTheme();
});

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
updateTheme();
loadQuestions();
