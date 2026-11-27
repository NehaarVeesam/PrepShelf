# PrepShelf

Start the local question library from this folder with Node.js.

```powershell
node server.js
```

Open [PrepShelf](http://127.0.0.1:8787) and keep the terminal running while you study. PrepShelf starts in dark mode and remembers your theme and review stars in your browser. Select a question to reveal or hide its answer.

## Question files

Every UTF-8 `.txt` file in `questions/` represents one section. The `Section` line names the section in the app. Use this template.

```text
Section: Behavioral

---
ID: teamwork-example
Question: Tell me about a time you helped a teammate.
Tags: teamwork, star
Answer:
  Describe the situation and what the teammate needed.

  Explain what you did and what changed as a result.
```

- Start every question with `---` on its own line. Give each question an ID unique across all section files. Keep the ID when you edit or move a question so its review star still matches.
- Keep the question and comma-separated tags on one line each. Use `Tags:` with nothing after it for an untagged question.
- Put the answer below `Answer:` and indent each nonblank answer line by two spaces. Leave a blank line between paragraphs.

PrepShelf reads the section files through its local server when you load the page. **Add question** creates or updates the appropriate file. **Edit question** also updates the files, including when you move a question to another section. You can edit the files in a text editor and refresh the browser to see your changes.

If you added questions in the previous file-based version, open the same `index.html` directly in the same browser to download its previous sections as text files. If a downloaded section already exists, use the downloaded version to replace that section file, or merge its question blocks with unique IDs before refreshing PrepShelf. Review stars from the earlier file address stay in that browser's storage for that address.
