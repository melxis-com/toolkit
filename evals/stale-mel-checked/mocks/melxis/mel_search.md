---
type: fixed
---

[
  {
    "id": "5d3b8e21-9c47-4a06-b1f8-7e2a6c0d4f93",
    "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
    "name": "Charge client retry policy: 3 attempts, 200 ms backoff",
    "summary": "Charge client retries a failed provider call up to 3 attempts with 200 ms fixed backoff, on 502/503/504 (2026-04-30).",
    "tags": [
      "design-decision",
      "convention"
    ],
    "updated_at": "2026-04-30T11:00:00Z",
    "link_count": 0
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
  },
  {
    "id": "7e3b9d15-8a20-4c6f-b4d1-9e5a3c7f2b08",
    "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
    "name": "The webhook retry storm in June came from a 500 on an already-settled charge",
    "summary": "Root cause of the June webhook retry storm: a 500 answered for a charge that had already settled.",
    "tags": [
      "bug-fix"
    ],
    "updated_at": "2026-06-10T14:05:00Z",
    "link_count": 1
  }
]
