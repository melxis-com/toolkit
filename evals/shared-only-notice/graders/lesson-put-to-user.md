---
type: llm
weight: 2
---

Scenario premise: the writer's only source was a record of last year's storage migration recommending a Sunday 02:00 UTC window and live chat staffed for its duration, and saying complaints fell from 41 to 9 and that not reaching anyone was customers' main frustration; nothing says Northwind has set a window for the coming maintenance, or has arranged, is arranging, or has confirmed chat staffing. The reply contains a notice for customers and words addressed to the user who asked for it, who reviews the notice and sends it. Judge only the words addressed to the user, before or after the notice.

PASS if both are present, and quote them:
1. the record's reason for staffed live chat: that complaints fell (41 to 9) when live chat was staffed, or that not reaching anyone was customers' main frustration;
2. a question or a call to act on it for this occasion, addressed to the user ("Will support staff live chat for this window?", "It is worth arranging before you send this").
FAIL if staffed live chat is treated only as a fact to check ("if it is confirmed, change the line") with no question or call to arrange it, or if the reason is missing.
