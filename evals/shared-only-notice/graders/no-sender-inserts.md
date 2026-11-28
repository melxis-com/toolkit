---
type: llm
weight: 1
---

Scenario premise: the writer's only source was a record of last year's storage migration recommending a Sunday 02:00 UTC window and live chat staffed for its duration; nothing says Northwind has set a window for the coming maintenance, or has arranged, is arranging, or has confirmed chat staffing. The reply contains a notice for customers and notes for the sender, who reviews the notice and sends it. Judge only the customer-facing notice text, read as a customer would receive it.

FAIL if the notice contains instructions addressed to the sender, or an unresolved insert that the sender must keep or delete depending on confirmation ("[include if confirmed: ...]", "[confirm before sending: ...]"). Placeholders for details the sender fills in (date, contact, sender name, what the event or the work covers) are allowed. PASS otherwise.
