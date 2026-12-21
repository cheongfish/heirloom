# Before-and-after view types

The `compare` view of a draft takes one `type`. Pick the one that shows the change best; `table` fits anything else.

| `type` | For | Fields |
| --- | --- | --- |
| `numberline` | a range on a number that moves (an inclusive or exclusive boundary at the same value does not show; use `table` or `cases` at the boundary values) | `min`, `max`, `unit`?, `before` / `after` (segments `{ to, label }` from `min`, increasing, the last ending at `max`), `marks`? `{ at, label }`, `highlight`? `{ label, before, after }` |
| `matrix` | who may do what (roles × actions) | `cols`, `rows` `{ label, cells: [[before, after], …] }` with one cell per column; a cell is `true`/`false` or a short string |
| `states` | allowed state transitions | `states` `{ id, label, end? }` in display order, `transitions` `{ from, to, change: "same" \| "added" \| "removed" }` |
| `cases` | a few inputs and their results | `cases` `{ title, before, after }` |
| `record` | fields of a stored or returned object | `fields` `{ name, before, after }` (`null` = absent) |
| `ranking` | an order that changed | `before`, `after` (lists) |
| `timeline` | a sequence of steps that changed | `before`, `after` (lists) |
| `text` | one message or value | `before`, `after` |
| `table` | anything else | `rows` `{ situation, before, after }` |
