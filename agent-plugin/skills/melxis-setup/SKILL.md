---
name: melxis-setup
description: 'Set up Melxis after installing or signing in: check that the connection works, then, with the user''s consent, add the Melxis lines to their own instruction file (or bring an older version up to date) so the memory skill opens at the start of each session, after a resume and whenever new instructions come in, and the task skill opens for work that spans steps or sessions. Use when the user asks to set up Melxis or check it ("set up Melxis", "Melxis をセットアップして", "Melxis の設定", "does Melxis work", "Melxis つながってる？"), or right after installing or signing in to Melxis.'
---

# Set up Melxis

Two steps: check the connection, then offer the Melxis lines for the user's instruction file. Finding and reading the hive for a piece of work is the **melxis-memory** skill's job, not this one's.

## 1. Check the connection

Call `hive_search()` once, with no arguments. It only reads.

- If it answers, the connection and the sign-in work. Say so in one line and how many hives the account can reach.
- If the tool is unavailable or the call fails on authentication, a token or the connection, say that the check did not succeed and ask the user to connect or sign in to Melxis in their client's plugin settings, then retry once they confirm. On Codex CLI, suggest `codex mcp login melxis`. On Copilot CLI, suggest `/mcp auth melxis`. Then go on to step 2 anyway: the lines work once the sign-in does.

## 2. Offer the Melxis lines

Nothing in the plugin can open a skill at the start of a session, after a resume or when new instructions come in mid-task; the user's own instruction file can. These are the lines:

```text
Melxis:
- Use the melxis-memory skill at session start, after a resume, clear or compaction, and whenever a new request, instruction or decision comes in, even mid-task.
- Use the melxis-task skill when work takes several steps or carries over to another session, and when it is verified, blocked, handed over or done.
```

They go into the user's own file, loaded in every project:

| Client | File |
|---|---|
| Claude Code | `~/.claude/CLAUDE.md` |
| Codex | `AGENTS.override.md` in `$CODEX_HOME` (`~/.codex` when unset) if that file has any text in it; otherwise `AGENTS.md` there |
| Copilot CLI | `~/.copilot/copilot-instructions.md` |

Codex reads only one of its two files: the override when it has text, and `AGENTS.md` only when it does not. Lines in the file Codex does not read have no effect.

**The Melxis block.** A Melxis block in the file takes one of two forms. A line that starts with `Melxis:` and has text after it on the same line is a block by itself: that one line only. The earlier single-line version, `Melxis: At session start, after resume and after compaction, use the melxis-memory skill.`, has this form. A line that is just `Melxis:` is a block together with every line right below it that starts with `- `, up to the first line that does not. The current lines above have this form. Every version, now and in the future, takes one of these two forms. Treat a block as one unit: compare it, replace it or leave it whole.

1. Read the file and find the Melxis block.
   - If the block matches the lines above exactly, tell the user it is already set up and stop. Write nothing.
   - If there is no block, the change is to add the lines.
   - If the block differs, it is from an earlier version (or was edited by hand). The change is to replace that block with the lines above, in the same place.
   - If the file has more than one block, the change is to keep one, with the lines above, where the first block was, and remove the others.
   - On Codex, if the block is only in the file Codex does not read, tell the user that file is not read, leave it as it is, and go on with the file from the table.
2. Show the user the file and the change, and ask whether to make it. When replacing, show the block that is there now and the lines that would take its place. Say that the lines apply in every project and only open the Melxis skills, which read nothing when a request has nothing to do with a project.
3. Only with a clear yes, write the change:
   - To add: append the lines at the end of the file, after one blank line when the file does not end with one. Create the file if it does not exist.
   - To replace: put the lines where the old block was, and remove the old block.
   - Change nothing else in the file — no line outside the Melxis block is moved, reworded or removed.
4. If the user says no, or does not answer clearly, write nothing. Tell them they can add the lines themselves later, and show them again.
5. After writing, read the file again and confirm that it holds one Melxis block and that it matches the lines above.

Report what was verified and what was written, in a few lines. For recall and saves from here on, use **melxis-memory**; for work tracked across sessions, **melxis-task**.
