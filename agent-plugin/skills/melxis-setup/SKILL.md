---
name: melxis-setup
description: Verify a freshly installed Melxis plugin and find the hive for the user's work. Use during plugin onboarding, right after installing or signing in to Melxis, or when the user asks to check the setup or the connection ("does Melxis work", "set up Melxis", "Melxis つながってる？"). Read-only; it never writes.
---

# Set up Melxis

Verify the connection with read-only MCP calls. A linked computer, local files, and a shell are not required.

1. Know what the work is before choosing a hive: what the user says it is, or the project's own name — from its repository, manifest or main document. A folder name is not that name: it is often a generic word (toolkit, app, scripts) that another project's hive carries too. Use the project or area the user has already named; if it is unclear, ask what work they want to continue with Melxis.
2. Search hives by those names — `hive_search(names: [...])` when the tool accepts `names`, otherwise one `query` per name. Identify hives by id together with `own`, never by name alone: names collide across accounts.
3. Read `hive_context_get` for each own hive (`own: true`) that could be the one. A hive is a candidate for this work when any sign points at it: its name matches the work's name, or its guide or recent activity names this same project — its product, repository, package or service. These signs count equally: when every sign points at one own hive, that is this work's hive. When they do not settle it (no guide, little activity), search that hive's mels for the project's names: `mel_search(query: "<names>", hive_ids: ["<hive id>"])`. Work of the same kind for something else is not a sign. For the hive that fits, that read gives its guide (how work is done there), the mels it points at, and its recent activity (the 10 most recently touched tasks, with who last touched each); then `task_search(hive_id, sort: "recency", limit: 10)` for the same picture, unless that response already carried `recent_activity` (older servers do not return one). Search relevant mels with `mel_search` and read a full body with `mel_get` when its summary says you need it. Read `task_get` only when the user asks to continue tracked work.
4. With only shared hives, search accessible mels with `mel_search`. Shared hives are read-only and expose neither tasks nor their owner's guide.
5. When the signs disagree — a hive matches only by name and its guide puts this work out of scope, or one hive fits by name and another by what it holds — or only a shared hive fits, or none does, look at every hive (`hive_search()` with no arguments), then ask the user where to save, or whether to create a hive, before the first write. When nobody can answer, leave it unsaved and say why. With no matching hive, say that the connection works but this work has no matching hive yet. At the first save-worthy moment, propose a name and purpose and wait for agreement before creating one with `hive_create`.

Report what was actually verified — which calls succeeded, which hive was found — and offer one useful next action based on the results, such as continuing a task or recalling a decision. For ongoing recall and saves, use the **melxis-memory** skill; for cross-session work, use **melxis-task**.

## Clients without hooks

In clients that run no lifecycle hooks (a plugin installed from a directory, ChatGPT), nothing reminds the agent to read the hive at the start of a conversation. Offer the user this line for their custom or project instructions, so the guide and recent activity are read before work in that hive begins:

> When I start project work, first call hive_search for the project; if a hive I own matches, call hive_context_get for it, then search Melxis mels for anything that bears on the work and use it. Keep this silent unless it changes the answer.

GitHub Copilot runs the session-start hook only: nothing repeats the reminder later in a long conversation or after it is summarized. The same line covers that gap there; it goes in `.github/copilot-instructions.md` or `AGENTS.md`.

## If something fails

If a tool is unavailable or authentication fails, say that verification did not succeed and ask the user to connect or sign in to Melxis in their client's plugin settings. Retry after they confirm. On Codex CLI, suggest `codex mcp login melxis`. On Copilot CLI, suggest `/mcp auth melxis`. Installing the package alone does not verify the connection, and setup does not guarantee that every later session reads the hive.
