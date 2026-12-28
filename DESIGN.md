# RPay design: Esports Broadcast

Chosen 2026-12-25. The user app and the sign-in screens borrow the look of BGMI / Free Fire
tournament graphics: flat colour blocks, condensed caps, one yellow. Admin keeps the light
default theme.

## Where it lives

- Tokens: the `.dark` block in `src/app/globals.css`. `AppShell` and `(auth)/layout.tsx` add the
  `dark` class, so only those subtrees use it. There are no user-side portals (dialogs and toasts are admin-only).
- Display font: Oswald 500/700 as `--font-display` (`font-display` utility), loaded in `src/app/layout.tsx`.
- Under `.dark`, `h1`, `h2`, card titles and buttons are set in Oswald caps with 0.04em tracking.

## Palette

| Role                | Token                                       | Use                                                                 |
| ------------------- | ------------------------------------------- | ------------------------------------------------------------------- |
| Ground              | `--background` near-black                   | page                                                                |
| Panel               | `--card` / `--muted`                        | blocks, rate strip, inputs                                          |
| Yellow              | `--primary`                                 | main buttons, selected tab, score-box band, unread dots, focus ring |
| White               | `--secondary`                               | second action (Sell RP)                                             |
| Green / amber / red | `--success` / `--warning` / `--destructive` | done / review / failed                                              |

## Signature

- Home score box: yellow band ("Available balance"), the balance in big Oswald, then a stat row.
- Rate strip: today's buy and sell rate per RP. Static, no scrolling ticker.
- Status chips: square corners, Oswald caps (`StatusBadge`, shared with admin).
- Amounts that matter (balance, amount inputs, feed rows) are set in Oswald with tabular numerals.

## Rules kept

No gradients, shadows only on overlays, motion ≤150ms, radius 0.375rem, money via `<Money>` / `<RpAmount>`,
status via `<StatusBadge>`, checked at 360px. Never put a bar down one side of a rounded box;
use a full band or a dot instead.
