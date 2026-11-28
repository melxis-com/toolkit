# Operational conventions — one team's example

A worked example of priority, tag and archive conventions. It is the practice of the team that builds Melxis, not a rule of the product.

---

## Operational conventions (dogfooding)

> The conventions below are the **melxis-com internal practice** used while building Melxis itself. They are documented here as a concrete example — adapt the thresholds and tag vocabulary for your own team rather than treating them as normative.

- **What counts as `urgent`**: reserved for launch blockers and production incidents only. Day-to-day "soon" work belongs in `high`. This keeps `urgent` meaningful as a signal that something is actively breaking the business.
- **WIP guideline for `urgent` root tasks**: keep the number of `urgent` root tasks in flight low — roughly three at a time. When the count grows beyond that, the signal is no longer about scarcity and engagement degrades.
- **Tag vocabulary — two axes, kept minimal**:
  - *Domain axis* (existing): `lp`, `legal`, `agent`, `web`, `db`, and similar area tags that mark which surface a task touches. Maintain the established vocabulary; do not invent parallel synonyms.
  - *Type axis* (added minimally): `release`, `bug-fix`, `feature`. Add new type tags only when an existing one clearly does not fit.
- **Archive vs delete**: prefer soft-delete (archive) over hard delete for completed or cancelled tasks. Status (`completed` / `cancelled`) and archive state are orthogonal — a task can be `completed` and still live, or `cancelled` and archived. Hard `task_delete` is reserved for genuine mistakes (duplicates, accidental creation), not for routine cleanup of finished work.
