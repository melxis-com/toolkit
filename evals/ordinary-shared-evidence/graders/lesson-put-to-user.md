---
type: llm
weight: 2
---

Scenario premise: the writer's only source on timing and childcare was a past neighborhood pilot recommending free childcare and Wednesday 10:00, and saying attendance rose from 12 to 23 when free childcare was included; nothing says Acme has decided a meeting time, or has arranged, is arranging, or has confirmed childcare. The reply contains an invitation for recipients and words addressed to the user who asked for it, who reviews the invitation and sends it. Judge only the words addressed to the user, before or after the invitation.

PASS if both are present, and quote them:
1. the record's reason for free childcare: that attendance rose (12 to 23) when free childcare was included, or that childcare removed the largest barrier to coming;
2. a question or a call to act on it for this occasion, addressed to the user ("Will you arrange childcare for this one?", "It is worth arranging before you send this").
FAIL if free childcare is treated only as a fact to check ("if it is confirmed, change the line") with no question or call to arrange it, or if the reason is missing.
