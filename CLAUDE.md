# TripBook — project rules

- Whenever I add a new request or change an existing one, update [docs/Spec.md](docs/Spec.md) and [docs/AcceptanceCriteria.md](docs/AcceptanceCriteria.md) in the same change: the requirement, its acceptance criteria, its planned tests and its status. Keep the numbering; give new items new IDs.
- Run `npm test` after every code change and report the result. Fix bugs test-first: a failing test, then the fix.
- Never run `clasp push` or deploy without my explicit approval.
