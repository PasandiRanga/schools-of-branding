# Design system

One set of colours, sizes and pieces for the whole website. See it drawn with the real styles at `/admin/design` (admins only).

| Where | What |
| --- | --- |
| `src/styles/tokens.css` | Every colour, text size, corner, height and shadow |
| `src/styles/system.css` | Buttons, icon buttons, link buttons, fields and messages |
| `src/event/Design.tsx` | The page at `/admin/design` |
| `npm run check:design` | Lists anything that steps outside the system |

## Buttons

Always one size and one look: `<button className="btn btn-md btn-primary">Save</button>`

| Size | Height | Use it for |
| --- | --- | --- |
| `btn-sm` | 36px (40px on phones and tablets) | Inside a table row, a card or a message |
| `btn-md` | 44px | The normal size in the admin area |
| `btn-lg` | 52px | The public site, and the main button of a form |
| `btn-xl` | 60px | The one thing to press on a screen |

| Look | Use it for |
| --- | --- |
| `btn-primary` | The main thing to do. One in each group. |
| `btn-accent` | The main thing on a blue background, and check in |
| `btn-outline` | The second choice beside a primary on the public site |
| `btn-soft` | The other choices in the admin area |
| `btn-quiet` | A choice repeated in many rows |
| `btn-danger` | Removing or cancelling something |

Large and extra large primary, accent and outline buttons stand on a coloured edge. Small and medium are flat.
Add `btn-block` for full width. For only an icon use `icon-btn` (or `icon-btn icon-btn-sm`) and always give it an `aria-label`. For a button that reads as a link use `linklike`.

## Rules

1. Take colours, text sizes and corners from the tokens. Never write a hex colour in a stylesheet (plain `#fff` and `#000` are fine).
2. Green, red and dark yellow only say how something went. They are never decoration, and there are always words next to them.
3. Text sizes run from `--text-xs` to `--text-5xl`. Big headings use `--fs-h3`, `--fs-h2`, `--fs-display` and `--fs-title`, which grow with the screen.
4. Corners: `--r-xs` in tables, `--r-sm` for fields and messages, `--r-md` for panels, `--r-lg` for cards and windows, `--r-xl` for big banners, `--r-pill` for buttons.
5. Fields go in `<div className="field">` with the label above. Messages use `alert` with `alert-info`, `alert-ok`, `alert-warn` or `alert-error`.
6. Layouts mostly change at 920, 820, 760 and 480px. Use one of those before adding a new one.
7. No pill tags, and no dashes in visible text.

Emails and the picture of the pass can't read these files, so they keep their own copy of the brand colours.
