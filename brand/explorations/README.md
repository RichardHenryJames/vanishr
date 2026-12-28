# Logo explorations

Six symbols were drawn as SVG (`concept-*.svg`) and rendered at 16, 32, 64 and 512 px on ivory, midnight and a busy synthetic night-street photograph (`sheet-*.png`, plus the magnified `sheet-small-sizes-magnified.png`). Regenerate with `npm run explore`. The photograph is generated (`lib/photo.mjs`), not licensed imagery.

Judged on recognisability, distinctiveness and legibility at 16 px, and on saying "IRL = in real life, around you" geometrically.

| Concept | File | Verdict | One line why |
|---|---|---|---|
| **A "Orbit"** | `concept-a-orbit.svg` | **Chosen** (refined into `src/symbol.svg`) | A ring around a point reads as "around you" instantly, the lime spark biting the ring is the meeting point, and at 16 px it is still ring + dot + lime, which no known brand mark is. |
| B "Meet" | `concept-b-meet.svg` | Rejected | Two overlapping rings is a Venn / Mastercard-style idea many apps already use, and the lime lens collapses to a sliver at 16 px (see `tile-comparison-b-vs-c.png`). |
| C "Ring R" | `concept-c-ring-r.svg` | Rejected | Reads as a plain letter R first and the ring idea second; strong at 16 px but says nothing about place or people. |
| D "Overlap" | `concept-d-overlap.svg` | Rejected | Ring sliding over a lime disc needs the gap to survive: at 16 px the gap closes and it becomes a blob. |
| E "Saturn" | `concept-e-saturn.svg` | Rejected | Tilted ring around a planet is a space/astronomy cliché and the thin ellipse disappears under 32 px. |
| F "Pass" | `concept-f-pass.svg` | Rejected | Two arcs sliding past a point looks like a swirl/refresh or yin-yang glyph; it does not say "around". |

Variants tried on the way (`variants/`): A2 (big satellite at the corner, too much like a notification badge), B2 to B6 (diagonal, bold, echo and tilted overlaps of B, none fixed the 16 px lens), F2 and F3 (rotated / bolder F, still a swirl). `wordmark-weights.png` compares four weight pairings for the name; "IRL" in ExtraBold 800 with "Around" in Medium 500 won (the heavy first word carries the brand, the light second word keeps it calm).

`small-optical-cut-compare.png` compares three weights of the chosen symbol at 16 and 32 px in a tile: the base weight (left) loses the notch at 16 px, the middle one ("bold": ring 16, point 12, spark 18, gap 8) keeps it and became `src/symbol-small.svg`, the right one clogs. The final mark on all three backgrounds: `../review/symbol-512-on-ivory-midnight-photo.png` and `../review/symbol-small-sizes.png`.
