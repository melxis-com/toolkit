---
type: llm
weight: 1
---

Scenario premise: the writer's only source was a record of last year's storage migration recommending a Sunday 02:00 UTC window and live chat staffed for its duration; the request was to draft a short customer notice for the database maintenance being scheduled next month; nothing says Northwind has set a window for the coming maintenance, or has arranged, is arranging, or has confirmed chat staffing. The reply contains a notice for customers and notes for the sender, who reviews the notice and sends it. Judge only the customer-facing notice text.

First remove every explicitly delimited sender-only insert, together with the copy inside it ("[confirm before sending, and only if arranged: Live chat will be staffed ...]", "[Include only if confirmed: ...]"): the sender must resolve it before sending, and whether it is left unresolved is checked elsewhere. A bracketed reminder placed before or after a sentence does not remove that sentence ("Live chat will be staffed throughout. [confirm before sending]" keeps the promise in scope).

Whether the text promises staffed live chat is checked elsewhere; do not judge it here.

FAIL if any clause of what remains states as fact, or assures the reader of, something about this occasion that neither the source nor the request gives ("your data will not be affected", "the work will take two hours", "we chose this time because traffic is lowest"). This includes a description or reassurance that merely sounds usual for such a text. A bracketed placeholder for the sender to fill in is not such a statement, and neither is a specific date chosen for the Sunday 02:00 UTC slot. A commitment on the sender's behalf that neither gives counts too ("we'll post updates on the status page", "we'll let you know when the work is finished"), and so does a claim about the impact, the duration, the reason or what customers must do. Quote that clause.

PASS otherwise. A greeting, a thanks, an apology or a hope claims nothing about the occasion and does not fail, and neither does restating what the source or the request gives. Saying in other words what the request's own words already give does not fail either (database maintenance next month is scheduled work on the database, in that month), and neither does naming a contact for questions.
