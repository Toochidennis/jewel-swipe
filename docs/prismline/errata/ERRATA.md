# Spec v2 Errata

Corrections to **lower-priority** spec wording that conflicts with a higher-priority document under 00 §"Authority and conflict resolution". The canonical documents are not edited; read the referenced text as corrected below. Errata never change gameplay. A behavior change needs a change request.

| ID | Location | Original text | Conflicts with | Read as | Decision |
|---|---|---|---|---|---|
| E-001 | `04_ARCHITECTURE_API_CONTRACT.md` §F, line 90 | "For a no-move Advance Row, the event transcript starts with `TurnStarted` + `RowAdvanced` and then follows shift, insert, **clear, gravity**, score, game-over/preview as appropriate." | `02` R06 ("After insertion: settle gravity unconditionally **before** checking for completed lines"), R08 (Advance "follows the same post-insertion resolution"), R09 step 6 | "… then follows shift, insert, **gravity, clear (repeat gravity/clear to a fixed point)**, score, game-over/preview as appropriate." | ADR-0005 |
| E-002 | `05_UI_UX_MOTION_AUDIO.md` §E, line 65 | "Events are causal: show the movement, then show **which row cleared, then gravity**, then insertion; never animate a contradictory board." | `02` R03 ("update bar X, apply gravity, then test for complete rows"), R05, R09 steps 4 and 6; `10` §"Event-driven animation" ("Follow actual event order") | "Events are causal: show the movement, **then gravity, then which rows cleared (then any further gravity and clears, in engine event order)**, then insertion; never animate a contradictory board." Presentation always follows the engine's event order. | ADR-0005 |

Sources: audit findings A-07 (Reviewer A) and B-03 (Reviewer B), consolidated as C-06 in `docs/prismline/reviews/SPEC_V2_AUDIT.md`.
