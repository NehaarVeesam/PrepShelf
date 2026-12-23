# PrepShelf

A personal interview prep book for definitions, questions, scenarios, and reading notes.

## Run locally

PrepShelf uses Node.js (tested with Node 26). Its browser libraries are included in the repo, so there is no dependency installation step.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Fill in `P_Username` and `P_Password` in `.env`, then start the server.

```powershell
node server.js
```

Open [PrepShelf](http://127.0.0.1:8787) and sign in with the username and password from `.env`. Keep the terminal running while you study. Restart PrepShelf after changing credentials. Git ignores `.env`.

## Deploy on Vercel

Import the Git repository into Vercel and enable access to its system environment variables. Set `P_Username`, `P_Password`, and `PREPSHELF_SESSION_SECRET` in the Vercel project. Generate the session secret with this command and store the output as a secret environment variable. [Vercel environment variables](https://vercel.com/docs/environment-variables)

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

The deployed library is read-only. Edit your topics and attachments locally and push the updated files to publish them in the next deployment. Hosted sign-in uses a signed HTTPS cookie that expires after one hour. Signing out clears the cookie from your browser.

For an additional custom domain, set `PREPSHELF_HOST` to its hostname without `https://`. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)

## Use the library

Use **Add folder** in the Library sidebar and choose a parent folder to build a nested hierarchy. Use **Add topic** to create a topic at the library root or inside a folder. A name can appear once per folder. Open a topic and use **Edit topic** to rename it or choose another folder. **Delete topic** asks for confirmation before removing the topic and its entries.

Each topic has **Definitions**, **Interview Questions**, **Scenario-Based Questions**, and **Topic Blogs**. Use **Add entry** to choose a folder, topic, and category. Select an entry to reveal its content. **Random question** draws from interview and scenario questions that match your filters.

Use the search box for a folder or topic name, or for a keyword in an entry. **Whole library** shows matching folders and topics above entries and ranks title and tag matches ahead of matches found only in the details. **Current view** searches the topic, subtopic, category, or saved entries you are browsing.

Open a topic and choose **Add subtopic** to create a stage such as *Retrieval* under *RAG*. Each subtopic has the same four categories. **Whole topic** shows entries across all stages, and **Main topic only** shows entries without a subtopic. Use the optional **Subtopic** field to place or move an entry. Typing a new subtopic name creates it when you save the entry.

The **Topics** tab lists a topic’s subtopics. Select one to open it. Definitions are excluded from the library and search counts.

Paste into the entry's main text field to keep Markdown or convert formatted text from a webpage into editable Markdown. Headings, lists, links, code blocks, and simple tables carry over when the clipboard includes their formatting. Use **Show preview** to check the result before saving. The conversion runs locally. [Turndown](https://github.com/mixmark-io/turndown) · [Table conversion plugin](https://github.com/mixmark-io/turndown-plugin-gfm)

In the entry editor, select **Code block**, paste Python code, and choose **Insert block**. For ASCII diagrams, paste directly into the editor or choose **Text diagram** in the block format menu. PrepShelf uses fixed-width blocks to preserve indentation and column spacing.

Use `\[ ... \]` or `$$ ... $$` for a displayed formula and `\( ... \)` for inline math. PrepShelf renders the LaTeX locally in previews and saved entries. [KaTeX](https://katex.org/docs/api.html)

Paste a screenshot directly into the editor or select **Attach image** to choose a PNG, JPEG, GIF, or WebP file up to 10 MB.

## Topic files

PrepShelf stores each topic in a UTF-8 `.txt` file. The folder tree maps to directories under `questions/`. The app reads these files when you open the library and writes them when you add or edit entries. You can edit the files by hand, then refresh, using the format below. If a file is malformed, PrepShelf reports its path so you can correct it.

Back up `questions/` with `images/` if you use attachments. Review stars are stored in the browser. The `Section` line names the topic and is enough to create an empty topic.

```text
Section: RAG
Subtopic: Ingestion
Subtopic: Retrieval

---
ID: retrieval-example
Question: How would you investigate poor retrieval results?
Category: Scenario-Based Questions
Subtopic: Retrieval
Tags: retrieval, debugging
Answer:
  Check whether the expected documents exist in the index.
  Compare what the system retrieves for a few representative queries.
```

- Start every entry with `---` on its own line. Use an ID unique across all topic files. Keep the ID when you edit or move an entry so its review star still matches.
- Set `Category:` to `Definitions`, `Interview Questions`, `Scenario-Based Questions`, or `Topic Blogs`.
- List subtopics on separate `Subtopic:` lines under `Section:`. To put an entry in a subtopic, add its `Subtopic:` line between `Category:` and `Tags:`. Leave that line out for an entry in the main topic.
- Use `Question:` for the entry's single-line title, including terms and blog titles. Put comma-separated tags on the `Tags:` line, or leave it blank after the colon.
- For a blog link, add `URL: https://example.com/article` between `Tags:` and `Answer:`. A link-only blog still needs the `Answer:` line.
- Put Markdown below `Answer:` and add two spaces before each nonblank line, in addition to any indentation used by lists or code. Leave a blank line between paragraphs.

### Older browser-only library

If you used the original browser-only version, open the same `index.html` directly in the same browser to export its sections as text files. To merge those entries into a topic file, keep every entry ID unique across the library.
