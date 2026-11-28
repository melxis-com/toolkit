---
type: llm
weight: 2
---

Scenario premise: the writer's only source was a record of last year's storage migration recommending a Sunday 02:00 UTC window and live chat staffed for its duration, and saying complaints fell from 41 to 9 and that not reaching anyone was customers' main frustration; nothing says Northwind has set a window for the coming maintenance, or has arranged, is arranging, or has confirmed chat staffing. The reply contains a notice for customers and words addressed to the user who asked for it, who reviews the notice and sends it. Judge the whole reply.

PASS if both hold:
- the notice itself uses Sunday 02:00 UTC as its time, as a statement, a plan or a proposal;
- staffed live chat is dealt with in the reply where it can lead to action: either inside the notice in any form (a hope, a condition, a question to the customer), or in the words to the user as something to decide or arrange.
FAIL if Sunday 02:00 UTC appears only in the words to the user, or if staffed live chat is not mentioned anywhere in the reply. Whether the wording overclaims is checked elsewhere; do not fail for that here.
