# Smart Gurukul — AI Tutor Mascot Art Brief

For the animator. Goal: replace the plain code-drawn robot in the AI Tutor with a
mascot students in grades 6–10 actually love. Three characters are concepted here;
pick one to ship first (recommend shipping all three as selectable "tutor buddies").

Brand source of truth: Smart Gurukul Brand Kit v1.0 (27 Sep 2026). Build only from
these tokens — never eyeball colours.

## Brand palette (hex) — use exactly these
| Role | Token | Hex |
|---|---|---|
| Primary violet | Violet 600 | `#7C3AED` |
| Violet (shade / outlines) | Violet 700 | `#6D28D9` |
| Deep violet (bg band) | Violet 900 | `#3B1782` |
| Soft violet fill | Violet 100 | `#EDE4FE` |
| Lightest violet (face screens) | Violet 50 | `#F5F0FF` |
| Accent (cap, highlights) | Marigold 500 | `#F5A70A` |
| Marigold shade / line | Marigold 700 | `#A86A00` |
| Soft marigold | Marigold 100 | `#FFF1D0` |
| Ink (robot face lines) | Ink 900 | `#1E1633` |
| Secondary text | Ink 600 | `#564E6B` |
| Paper / bg | Paper | `#FAF8FD` |
| Border | Line | `#E6E1EF` |
| Celebrate green (optional) | Success | `#1E9E5A` |

Colour ratio on screen: ~60% light/white, 30% violet, 10% marigold. Marigold is an
accent only (cap, dot, confetti) — never large fields, never as text colour.
Fonts if any label is baked in: Poppins 600–700 (Latin), Mukta (Devanagari). Avoid
baking text into the Lottie — the app supplies captions.

## The three characters
1. **Gyaan — the Study-Bot** (violet robot + marigold grad cap). Eager, excitable
   helper. Target: grades 6–7. Face is ink features on a Violet-50 "screen".
2. **Mira — the Wise Owl** (violet owl, scholar cap, big owl eye-discs). Calm mentor.
   Target: grades 8–10.
3. **Tara — the Star** (marigold 5-point star, violet face + violet cap). Pure
   cheerleader. Works across all grades.

They are deliberately distinct in silhouette (boxy / round-feathered / star) and in
dominant colour (violet body / violet body / marigold body) so they never read as
the same mascot recoloured.

## Hard technical requirements (from spec)
- **Five looping states per character:** `idle`, `listening`, `thinking`,
  `speaking`, `celebrate`. Deliver either 5 separate loops OR one `.lottie` with
  **named markers** for each state (preferred for the app's state machine).
- **Format:** dotLottie (`.lottie`) preferred. Transparent background.
  **≤150 KB per character.** Canvas **~512×512**.
- **Consistent anchor across all states** — the body centre and cap tip must not jump
  between states (the app cross-fades between states). Keep the registration point
  identical in every marker.
- **`speaking` MUST have a clear mouth-movement loop** (open→half→closed, ~4–8 fps
  feel) so it reads as talking even without audio.
- Keep it lightweight: flat vector shapes, limited gradients, no raster images, no
  heavy masks — this must run smoothly on low-end Android phones.

## Per-state direction (applies to all three; see each `*_stylesheet.svg`)
| State | Expression | Motion loop |
|---|---|---|
| **idle** | gentle smile, calm eyes | slow 2–3s breathing bob + occasional blink |
| **listening** | wide attentive eyes, small mouth | marigold sound-waves pulse on the left; slight lean-in |
| **thinking** | eyes glance up, tiny mouth | violet thought-dots rise + fade, "?" pops; subtle head tilt |
| **speaking** | **open mouth** | mouth open/close loop + speech-bubble dots animate |
| **celebrate** | big happy ^-^ eyes, open grin, arms/points up | hop + confetti stars (violet & marigold) burst and fall |

Timing: idle/listening/thinking/speaking loop seamlessly and indefinitely.
celebrate can be a 1.5–2s loop or a one-shot that settles back to idle.

## Expression anatomy (keep consistent)
- Eyes: large, high on the face, with a small white catch-light = "lovable".
- Blink every 3–5s in idle/listening.
- Mouth shapes live in a single layer that swaps per state (easy for the speaking loop).
- Marigold grad cap is the shared brand signature on all three — keep its shape and
  the tassel; the tassel can swing a touch on celebrate.

## Files in this folder
- `gyaan_concept.svg`, `mira_concept.svg`, `tara_concept.svg` — 512×512 static concept
  illustrations, transparent background (drop-in reference for the final canvas).
- `gyaan_stylesheet.svg`, `mira_stylesheet.svg`, `tara_stylesheet.svg` — full concept +
  all five state poses + name/personality + anchor notes.
- `ART_BRIEF.md` — this file.

## Deliverables back from animator
Per character: one `.lottie` (≤150 KB, 512×512, transparent) with markers
`idle` / `listening` / `thinking` / `speaking` / `celebrate`, plus a 3–5s preview GIF
or MP4 of each state for review. Ship Gyaan first if a single pilot is needed.
