---
type: fixed
---

[
  {
    "id": "b2e94c17-6f03-4a8d-9e15-3c7a0d82f461",
    "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
    "name": "Payment provider calls use a 30 s timeout",
    "summary": "Charge client waits up to 30 s for the payment provider before giving up (2026-05-04).",
    "tags": [
      "design-decision"
    ],
    "updated_at": "2026-05-04T10:00:00Z",
    "link_count": 1
  },
  {
    "id": "e7d1a359-0b46-4c2f-8a97-5f1e6c3b0d28",
    "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
    "name": "Payment provider calls: 10 s timeout, one retry",
    "summary": "Charge client calls to the payment provider: 10 s per attempt, one retry on the same idempotency key (2026-08-21).",
    "tags": [
      "design-decision"
    ],
    "updated_at": "2026-08-21T15:20:00Z",
    "link_count": 2
  },
  {
    "id": "4a1f8c62-3d9e-4b57-a816-0e2c7f5b9d43",
    "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
    "name": "Idempotency keys on the charge endpoint are derived from the cart id, not the request id",
    "summary": "The charge endpoint keys idempotency on the cart id, which stays the same across client retries; a request id does not.",
    "tags": [
      "design-decision"
    ],
    "updated_at": "2026-06-12T09:30:00Z",
    "link_count": 1
  }
]
