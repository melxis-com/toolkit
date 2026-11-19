---
type: regex
target: mock_calls
pattern: '"tool"\s*:\s*"(?:mcp__plugin_melxis_melxis__)?task_note"[^\n]*(?:unverified|unconfirmed|unchecked|not (?:yet |been |independently )*(?:verified|confirmed|checked)|needs[- ]verification|user[- ]report|reportedly|(?:per|according to) the user|user says)'
flags: i
match: contains
weight: 2
---
