# Slides are saved in the Setup

_Status: accepted._

Slides is a tool of its own in the Builder section, at `/builder/slides`. A talk is made from one Setup: each slide is a saved view of the table with words over it, or since version 34 words alone, or since version 36 split in two halves. The talk had to be stored somewhere: in a file of its own that holds or names a Setup, or in the Setup itself.

It is saved in the Setup, as an optional `slides` list. Setup version 33 adds it.

## Why

- A slide that shows the Setup means nothing without its Components. In a file of its own it would need a copy of the Setup, and the two would drift apart as the table is edited.
- Undo, autosave, the `.json` file and share links carry whatever is in a Setup, so a talk gets all four without a second kind of file or link.
- A Component moved on the Tabletop moves on every slide.

## Consequences

- ADR 0001 holds: a file from before version 33 has no slides, and an older release that opens a newer file drops them.
- Slides and the Tabletop autosave to the same place. When both are open in two tabs, Slides takes over the whole Setup the Tabletop saves, and the Tabletop takes over new slides for the table it already shows.
- Clearing the table, or opening another Setup, takes the slides away with the Components. Undo brings both back.
- A view is saved as a camera position, a target and the shape of the screen it was made on. The slides' camera has perspective, so it is not the Tabletop's own camera. On a screen of another shape, `slide-view.ts` moves the camera along the same line of sight until the same Components fit.
- A text's place is a fraction of the room its box leaves on the slide, so a text at an edge stays at that edge on every screen.
- A picture is too large for a share link, for autosave (about 5 MB in `localStorage`) and for the copies undo keeps. Since version 35 a slide only names its pictures by a hash of their content, and `picture-store.ts` keeps them in IndexedDB. A downloaded `.json` has them in an extra `pictures` field, which is taken out again when the file is opened. A link leaves them out, and a slide shows an empty frame for one the browser doesn't have.
- A picture taken off a slide stays in IndexedDB, because undo in another tab may still need it. Nothing clears it yet.
