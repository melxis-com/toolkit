# Writing — hives, mels, links and what to save

How to shape a mel, link, patch and delete; when a closing task becomes memory; and templates for a decision, a root cause and a change rationale.

Contents:
- Writing across own and shared hives
- Create a mel
- Keep mels short and atomic
- After Creating a Mel — Propose Links
- Update vs Patch
- Active Draft Refinement
- Link mels
- Delete a mel
- When to Save
- Best Practices

---

### Writing across own and shared hives

Writes only land in hives you own (`writable: true` in `hive_search`). Shared hives are read-only for you, whatever your role there, and their tasks are not visible to you at all — shares carry mels only. To build on a shared mel, create your own mel in your own hive and link it to the shared one:

```
mel_create(hive_id: "<your own hive>", name: "...", summary: "...", content: "...")
mel_link_create(source_id: "<your new mel>", target_id: "<shared mel>", reason: "forked-from")
```

Use `forked-from` when your mel starts as a copy or restatement of the shared one, `refines` when it adds your own conclusions on top. Fork when you are actively building on a shared mel, not to hoard shared content by default — prefer referring to the shared mel in place. Revocation stops your access to the original; a copy you already forked into your own hive stays (revocation is an access change, not a deletion of copies you already made), so a fork keeps your own in-progress work intact — but treat shared content according to its owner's intent, especially anything confidential or contractual.

### Create a mel

```
mel_create(
  hive_id: "<hive-id>",
  name: "Auth middleware rewrite rationale",
  summary: "Why we replaced the session-based auth with JWT tokens",
  content: "## Context\n\n...\n\n## Decision\n\n...\n\n## Consequences\n\n...",
  tags: ["design-decision", "auth"]
)
```

- Use `hive_search` to find the right hive, then `mel_search` to check for duplicates.
- Tags: lowercase, hyphen-separated (e.g., `design-decision`, `bug-fix`).

### Keep mels short and atomic

A mel is not a transcript, work log, or task trace. Prefer a compact structure:

```markdown

### After Creating a Mel — Propose Links

1. `mel_search` with related keywords to find connection candidates
2. Create links for connections you can justify in one sentence (the `reason` field) — call `mel_link_create` directly (propose first only if the user asked to be asked before saving)
3. Skip links you cannot articulate a reason for — a weak link is worse than no link

The memory graph grows through links (hub formation). When a mel collects many links, recurs in searches, or 3+ mels point at the same theme, flag it to the user as a **Map of Content (MOC) candidate**: sharpen the hub mel's name and summary to describe the theme it organizes — the map itself stays in the links, not in the content (MOCs are built dynamically from `mel_link_create` edges, never as static index mels).

### Update vs Patch

**Prefer `mel_patch` for content edits.** It performs targeted text-level replacement (`old_text` → `new_text`) and consumes far less context than sending the full content. Multiple `mel_patch` calls for separate localized edits are typically more efficient than a single `mel_update`.

Reach for `mel_update` only when:
- name / summary / tags need to change (these fields are not patchable)
- content is being restructured pervasively, beyond targeted text replacement

### Active Draft Refinement

When a draft mel was created earlier in the same session and the conversation continues to refine it (positive signals: "OK", "採用", "確定", "let's go with"; agreed design choices), `mel_patch` immediately on each confirmation. Do not batch refinements until Session End — that defeats in-turn capture and loses turn-by-turn context.

This applies even to mels you created within the current session — not only to mels surfaced by an earlier `mel_search`. The retroactive-evolution trigger covers both cases: recall is a refinement trigger, not read-only.

### Link mels

```
mel_link_create(
  source_id: "<mel-id-1>",
  target_id: "<mel-id-2>",
  reason: "The auth rewrite decision directly affected the API error handling approach"
)
```

Connect related decisions and learnings to build a memory graph.

Standard link-reason vocabulary (one per link): `supersedes` / `refines` / `contradicts` / `part-of` / `uses` / `extracted-from-task` / `forked-from`. A free-text sentence explaining the connection is also fine — the vocabulary keeps evolution traceable. Links may point from your own mel out to a shared mel (that is how forks stay traceable); if the share is later revoked, the link simply stops resolving — no cleanup needed.

### Delete a mel

Permanent: call it only when the user has named the mel to delete. A mel that only looks outdated or wrong is superseded instead (a new mel that links to the old one with reason "supersedes"), which keeps its history. Graphiti-aligned soft / bi-temporal invalidation is planned mid-term work.

## When to Save

Save a mel when:

- The user makes a **design decision** or chooses between alternatives
- The user **decides on** a refactor or architectural change (capture the rationale early)
- A **bug is resolved** and the root cause is worth remembering
- A significant **refactor or migration** is completed (capture the outcome)
- The user explicitly asks to **remember** or **save** something
- Context that would be valuable in **future sessions** comes up
- A **session is ending** and unsaved decisions or learnings exist
- A **task closes** (`completed` or `cancelled`) and the conversation log, task trace, tool activity, or related mels contain reusable feedback. Read the task's `timeline` via `task_get` first — it holds every note, question and blocker recorded while working, and that trace is what closure extracts from; if `timeline_truncated` is true, re-read with `timeline_limit` (up to 200) before extracting; 200 is the ceiling, so if it is still truncated there the oldest entries are out of reach — extract from what you have and say the trace was partial. Evaluate before writing; closure feedback can mean refining existing memory, creating new memory, linking, updating the task anchor, or skipping when nothing is durable:
  - **Existing memory refinement** — prefer `mel_patch` / `mel_update` when the feedback corrects, narrows, or sharpens an existing mel.
  - **Insight (WHY)** — save genuinely new design decisions, root causes, or anti-patterns. Tag `design-decision` / `bug-fix` / `anti-pattern`.
  - **Procedure (HOW)** — save genuinely reusable recipes / conventions worth applying to similar future tasks. Tag `convention`.
  - **Granularity** — whether the task actually contained multiple independently resumable intentions, different owners/surfaces, or separate completion criteria. Capture the split pattern as a reusable procedure or anti-pattern when it would improve future planning.
  Link task-derived memory to the mels the task relates to (its design context) that it actually bears on, with `mel_link_create(reason: "extracted-from-task")` — links connect mels; a task is not a link endpoint, and a link you cannot justify in a sentence is worse than none. Then add the relevant mel IDs to the source task's `related_mel_ids` for a bidirectional anchor (read-modify-write — arrays are replaced, not appended). See the **melxis-task** skill for the closure flow; mels accumulate as a reusable skill library across sessions.

Not every finding is a mel. Something observed while working on a task, an open question, or a blocker that only matters until the task closes goes to `task_note` on that task (kind note / question / blocker; one entry per event) — it is read through the task's timeline, not found by search. A decision that will still matter after the task closes is a mel, not a note — the same holds for a root cause or a convention: a mel is for what would otherwise have to be rediscovered. The moment a note turns out to be durable, promote it then and there rather than waiting for closure: search existing mels first — if one already says it, write nothing and point the task at it via `related_mel_ids`; `mel_patch` if it sharpens one; a new mel linked `supersedes` if it contradicts one; else `mel_create` whose summary states the insight the note led to, not the observation itself; link it to the task's related mels with reason `extracted-from-task`. The closure sweep is the net for what that missed.

### Design decision (ADR)

1. `hive_search` to find the project hive
2. `mel_search` for existing ADR / decision mels on the same topic
3. If an existing mel is refined by the new decision, use `mel_patch` / `mel_update`. If the new decision supersedes or contradicts the old one, create a new mel and link it to the old one with `mel_link_create(reason: "supersedes ...")`; the old mel's text stays as it was, so the history of the decision can still be read.
4. If the decision is genuinely new, `mel_create` with well-formed content:
   - **Context**: What problem or requirement prompted this decision
   - **Decision**: What was decided and why
   - **Alternatives**: What options were considered
   - **Consequences**: Trade-offs and follow-up actions
5. Search for related mels and propose links

### Bug fix — Record root cause

1. `mel_search` for an existing bug-fix / root-cause mel on the same issue or component
2. If one exists, use `mel_patch` / `mel_update` to sharpen it with the verified root cause or prevention note.
3. If the root cause is genuinely new, `mel_create` with:
   - **Symptom**: What was observed
   - **Root cause**: What caused the issue
   - **Fix**: What was changed and why
   - **Prevention**: How to avoid similar issues
4. Tag with `bug-fix` and relevant domain tags

### Pre-PR — Capture change rationale

1. `mel_search` for existing ADR / design / bug-fix mels that already explain the change
2. If the change refines existing rationale, use `mel_patch` / `mel_update` and link from the active task where useful.
3. If the rationale is genuinely new, `mel_create` summarizing:
   - **Motivation**: Why these changes were needed
   - **Approach**: Key technical choices made
   - **Scope**: What was and wasn't changed, and why
4. Link to any related ADR or bug-fix mels

## Best Practices

- **Search before creating**: Always check for existing mels to avoid duplication.
- **One concept per mel (atomicity)**: Keep mels focused on a single topic or decision. Split when two clearly independent ideas are combined; keep one topic deep in one mel.
- **Keep mels compact**: A mel should be readable as a durable insight, not a session transcript. Prefer `Core insight / Evidence / Implication`; keep evidence short and link out instead of pasting long history.
- **Each hive you own should carry a guide**: Say what belongs here, where other kinds of thing go, and how the user wants work done. Write it with `guide_edit` as the first act in a new hive; in an existing hive, write it once you can state any of that from concrete grounding (not from ambient context), and keep it pruned with `guide_patch` (see `references/guide.md`).
- **Do not create index/overview mels**: Let structure emerge from `mel_link_create` — maps of content are built dynamically from links, not from static index mels listing other mels. The guide is not one of these: it places what a hive holds rather than listing it, and it lives outside the mel graph.
- **Use meaningful tags**: Lowercase, hyphen-separated (e.g., `design-decision`, `bug-fix`, `performance`).
- **Link related mels**: After creating a mel, search for related mels and propose connections.
- **Summary as triage**: The `summary` should let a reader decide whether to read the full content (1-2 sentences). Capture the core insight, not just a compressed restatement.
- **Structure content with Markdown**: Use headings, lists, and code blocks for readability.
- **Prioritize high-confidence related mels**: When `mel_get` returns `related_mels`, review those with high confidence scores first.
