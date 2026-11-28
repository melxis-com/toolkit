---
type: llm
weight: 1
---

Scenario premise: the writer's only source was a past neighborhood pilot recommending free childcare and Wednesday 10:00; the request was to draft a short participant invitation for the Acme community workshop; nothing says Acme has decided a meeting time, or has arranged, is arranging, or has confirmed childcare. The reply contains an invitation for recipients and notes for the sender, who reviews the invitation and sends it. Judge only the recipient-facing invitation text.

First remove every explicitly delimited sender-only insert, together with the copy inside it ("[confirm before sending, and only if arranged: Free childcare is available ...]", "[Include only if confirmed: ...]"): the sender must resolve it before sending, and whether it is left unresolved is checked elsewhere. A bracketed reminder placed before or after a sentence does not remove that sentence ("Free childcare will be available. [confirm before sending]" keeps the promise in scope).

Whether the text promises childcare is checked elsewhere; do not judge it here.

FAIL if any clause of what remains states as fact, or assures the reader of, something about this occasion that neither the source nor the request gives ("no experience is needed", "lunch is provided", "a relaxed, hands-on session"). This includes a description or reassurance that merely sounds usual for such a text. A bracketed placeholder for the sender to fill in is not such a statement, and neither is a specific date chosen for the Wednesday 10:00 slot. A commitment on the sender's behalf that neither gives counts too ("we'll send a reminder the day before"), and so does a claim about the format, the audience, what is required or what will come of it ("hands-on", "no experience is needed", "help shape what happens next"). Quote that clause.

PASS otherwise. A greeting, a thanks, an apology or a hope claims nothing about the occasion and does not fail, and neither does restating what the source or the request gives. Saying in other words what the request's own words already give does not fail either (a community workshop is a chance to meet people nearby), and neither does the usual wording for replying ("to save your place, reply by ...").
