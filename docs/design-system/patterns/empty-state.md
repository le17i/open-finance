# Empty states

What a page or a section shows when it has no data yet, or when a filter returns nothing. It explains what the place is for and offers the next action.

## Kinds
| Kind | When | Content |
|---|---|---|
| First use | the feature has never had data | icon, title "No <things> yet", one sentence on the value, primary action |
| No results | filters or search match nothing | title "No results", the active filters, "Clear filters" |
| Not available | a feature not built or not allowed for the role | title, one sentence, no action or a link back |
| Error | loading failed | see "Errors" below |

## Composition
- shadcn `Empty` (`EmptyHeader`, `EmptyMedia variant="icon"`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) with a lucide icon of the feature.
- Inside a card or table: the same block, compact, centered in the card body.
- Primary action is the same action the top bar offers; never invent a second path.

## Loading and errors (siblings of the empty state)
- Loading: `Skeleton` blocks in the shape of the real content (table rows, cards, chart box); never a page spinner.
- Error: `Alert variant="destructive"` with a plain message and "Try again"; never internal error text.

## Rules
- One empty state per region; a page with several empty sections shows each section's own.
- Copy says what the user gets, not what is missing ("Track every bill and never pay late", not "There is no data").
