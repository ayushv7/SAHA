# SAHA design: subtle paper

Supersedes the colours in SPEC.md's Design section. The bans there still apply.

## Feel

A well-made printed textbook, not a skeuomorphic notebook. The texture is barely noticeable and the
content stays crisp.

## Tokens (`apps/web/src/styles/tokens.css`)

| Token       | Value     | Use                                            |
| ----------- | --------- | ---------------------------------------------- |
| `--paper`   | `#F8F6F1` | page                                           |
| `--sheet`   | `#FFFEFB` | cards, panels                                  |
| `--surface` | `#F3F1EA` | tinted callouts                                |
| `--ink`     | `#1C1F24` | text                                           |
| `--slate`   | `#55595F` | graphite: secondary text                       |
| `--rule`    | `#E6E1D6` | hairlines                                      |
| `--teal`    | `#0A7F6F` | primary (`--teal-ink` for text on `--surface`) |
| `--orange`  | `#C2410C` | limits, warnings, simulated                    |

All text is at least 4.5:1 on paper, sheet and surface (checked in Chrome with axe).

## Rules

- **Texture:** one inline SVG `feTurbulence` noise, fixed behind the page at about 4.5% opacity.
  It is under 2 KB, with no image files. Sheets get no texture.
- **Sheets:** 1px `--rule` border, 7px radius, shadow
  `0 1px 0 rule, 0 8px 24px rgb(28 31 36 / .06)`. No glassmorphism, no gradients.
- **Type:** Source Serif 4 headlines (−0.01em) and Atkinson Hyperlegible body. Line height 1.6,
  lines 70ch long.
- **Paper motifs, used sparingly:**
  - faint ruled lines behind transcripts and caption history
  - book index tabs for the lesson view
  - index-card quiz questions
  - margin notes beside cited passages
  - a hand-drawn underline on the home keyword only
- **Motion:** quiet. Sheets lift 2px on hover, the underline draws in once, and pages fade in over
  160ms. Reduced motion turns all of this off.
- **Accessibility profiles override paper:**
  - _High contrast_ is pure white and black, with no texture, no warm tint and no shadows.
  - _Dyslexia-friendly_ keeps the warm paper but drops ruled lines and uses wider spacing and
    60ch lines.
