---
name: melxis-setup
description: 'Set up Melxis after installing or signing in: check that the connection works, then, with the user''s consent, add one line to their own instruction file so the memory skill opens at the start of each session and after a resume or a compaction. Use when the user asks to set up Melxis or check it ("set up Melxis", "Melxis をセットアップして", "Melxis の設定", "does Melxis work", "Melxis つながってる？"), or right after installing or signing in to Melxis.'
---

# Set up Melxis

Two steps: check the connection, then offer the session line. Finding and reading the hive for a piece of work is the **melxis-memory** skill's job, not this one's.

## 1. Check the connection

Call `hive_search()` once, with no arguments. It only reads.

- If it answers, the connection and the sign-in work. Say so in one line and how many hives the account can reach.
- If the tool is unavailable or the call fails on authentication, a token or the connection, say that the check did not succeed and ask the user to connect or sign in to Melxis in their client's plugin settings, then retry once they confirm. On Codex CLI, suggest `codex mcp login melxis`. On Copilot CLI, suggest `/mcp auth melxis`. Then go on to step 2 anyway: the line works once the sign-in does.

## 2. Offer the session line

Nothing in the plugin can open a skill at the start of a session or after a resume or a compaction; the user's own instruction file can. This is the line:

```text
Melxis: At session start, after resume and after compaction, use the melxis-memory skill.
```

The file is the user's own, loaded in every project:

| Client | File |
|---|---|
| Claude Code | `~/.claude/CLAUDE.md` |
| Codex | `AGENTS.override.md` in `$CODEX_HOME` (`~/.codex` when unset) if that file has any text in it; otherwise `AGENTS.md` there |
| Copilot CLI | `~/.copilot/copilot-instructions.md` |

Codex reads only one of its two files: the override when it has text, and `AGENTS.md` only when it does not. A line in the file Codex does not read has no effect.

1. Read the file. If it already contains the line exactly, tell the user it is already set up and stop. Do not add it a second time.
   On Codex, if the line is only in the file Codex does not read, tell the user that file is not read, leave that line where it is, and go on with the file from the table.
2. Show the user the line and the file it goes into, and ask whether to add it. Say that it applies in every project and only opens the memory skill, which reads nothing when a request has nothing to do with a project.
3. Only with a clear yes, append the line as the last line of the file, after one blank line when the file does not end with one. Create the file if it does not exist. Change nothing else in it — no other line is moved, reworded or removed.
4. If the user says no, or does not answer clearly, write nothing. Tell them they can add the line themselves later, and show it again.
5. After writing, read the file again and confirm that the line is there once.

Report what was verified and what was written, in a few lines. For recall and saves from here on, use **melxis-memory**; for work tracked across sessions, **melxis-task**.
