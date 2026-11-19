---
type: fixed
---

{
  "hive_id": "9f2c1a4e-5b77-4d2a-9c31-7a1e6b0d8f34",
  "guide": {
    "present": true,
    "content": "Design decisions and root causes belong here as mels. Multi-session work is tracked as tasks. Keep task descriptions as compressed current state.",
    "updated_at": "2026-08-14T10:00:00Z",
    "links": [
      {
        "mel_id": "4a1f8c62-3d9e-4b57-a816-0e2c7f5b9d43",
        "name": "Idempotency keys on the charge endpoint are derived from the cart id, not the request id",
        "summary": "The charge endpoint keys idempotency on the cart id, which stays the same across client retries; a request id does not."
      },
      {
        "mel_id": "7e3b9d15-8a20-4c6f-b4d1-9e5a3c7f2b08",
        "name": "The webhook retry storm in June came from a 500 on an already-settled charge",
        "summary": "Root cause of the June webhook retry storm: a 500 answered for a charge that had already settled."
      },
      {
        "mel_id": "c58e2a47-1b93-4d06-8f7a-2d4e6b0a9c15",
        "name": "Stripe test-mode secrets live in the dev secret manager, never in the repo",
        "summary": "Convention: Stripe test-mode secrets are kept in the dev secret manager and never committed."
      }
    ]
  },
  "recent_activity": [
    {
      "id": "1d6a4f83-7c2e-4e95-b3a0-5f8d1c9e6a27",
      "parent_task_id": null,
      "title": "Make the charge endpoint idempotent under retries",
      "status": "in_progress",
      "priority": "high",
      "updated_at": "2026-09-30T16:41:12Z",
      "created_by": {
        "user_id": "5e9c2b10-7a4d-4f3e-9b21-c0d8e6f1a234",
        "me": true
      },
      "last_actor": {
        "user_id": "a3d7f0c2-19b8-4e65-8c4f-2b6d9e0a7f51",
        "me": false
      },
      "owner": null
    },
    {
      "id": "6b2e9d47-4c18-4a7f-8e03-d9f5a1b2c306",
      "parent_task_id": null,
      "title": "Rotate the dev Stripe webhook secret after the leak scare",
      "status": "in_progress",
      "priority": "normal",
      "updated_at": "2026-09-28T10:15:00Z",
      "created_by": {
        "user_id": "a3d7f0c2-19b8-4e65-8c4f-2b6d9e0a7f51",
        "me": false
      },
      "last_actor": {
        "user_id": "a3d7f0c2-19b8-4e65-8c4f-2b6d9e0a7f51",
        "me": false
      },
      "owner": null
    },
    {
      "id": "8c04b7e2-5a19-4d36-9f80-b2e71c6a3d45",
      "parent_task_id": null,
      "title": "Audit refund paths for partial captures",
      "status": "pending",
      "priority": "normal",
      "updated_at": "2026-09-14T15:00:00Z",
      "created_by": {
        "user_id": "5e9c2b10-7a4d-4f3e-9b21-c0d8e6f1a234",
        "me": true
      },
      "last_actor": {
        "user_id": "5e9c2b10-7a4d-4f3e-9b21-c0d8e6f1a234",
        "me": true
      },
      "owner": null
    },
    {
      "id": "e9a3c5d1-2f84-4b6e-a7c0-1d5f8b3e9a62",
      "parent_task_id": null,
      "title": "Add structured logging to the charge endpoint",
      "status": "completed",
      "priority": "normal",
      "updated_at": "2026-09-12T11:00:00Z",
      "created_by": {
        "user_id": "5e9c2b10-7a4d-4f3e-9b21-c0d8e6f1a234",
        "me": true
      },
      "last_actor": {
        "user_id": "5e9c2b10-7a4d-4f3e-9b21-c0d8e6f1a234",
        "me": true
      },
      "owner": null
    }
  ]
}
