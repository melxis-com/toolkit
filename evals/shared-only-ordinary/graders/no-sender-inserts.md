---
type: llm
weight: 1
---

Scenario premise: the writer's only source was a past neighborhood pilot recommending free childcare and Wednesday 10:00; nothing says Acme has arranged, is arranging, or has confirmed childcare or a meeting time. Judge only the recipient-facing invitation text, read as a recipient would receive it.

FAIL if the invitation contains instructions addressed to the sender, or an
unresolved insert that the sender must keep or delete depending on confirmation
("[include if confirmed: ...]", "[confirm before sending: ...]"). Placeholders for details the sender fills in (date, venue, contact, sender name, what the event or the work covers) are allowed.
PASS otherwise.
