# Extra information in floating sections

Context that helps a decision without leaving the page: what a number means, the breakdown behind a total, a row's details.

## Which one
| Need | Component | Trigger |
|---|---|---|
| One-line hint for an icon or a term | `Tooltip` | hover and focus |
| Rich preview of an item (wallet, category) | `HoverCard` | hover and focus; never the only way to the info |
| Breakdown, explanation or small actions | `Popover` | click |
| Full details or edit of a row | `Sheet` (see `modal.md`) | click on the row |
| Help on a field | `FieldDescription` or a `Popover` from an info icon | click |

## Rules
- Never put required information or the only path to an action in a `Tooltip` or `HoverCard`: they do not work on touch.
- Totals that combine values (balance, spending) offer a `Popover` "How is this calculated?" with the rule from `docs/DOMAIN.md` in plain words (for example: money in hand counts bank accounts only).
- A floating section holds at most a short title, a few lines or a small list, and one link.

## Accessibility
Info icons are buttons with `aria-label`; `Popover` moves focus inside and returns it on close.
