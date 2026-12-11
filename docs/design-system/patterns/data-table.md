# Tables

Lists of records: wallets, transactions, bills.

## Composition
- shadcn `Table` for short lists; the `DataTable` recipe (TanStack Table) when the list sorts, filters or pages.
- Toolbar above: search `Input`, filters as `DropdownMenu` checkboxes or `Select`, a period picker, and the active filters as removable `Badge`s.
- Columns: text left, amounts right with `tabular-nums`, dates in the user's locale, status as `Badge` with text (never color alone), row actions in a `DropdownMenu` (`MoreHorizontal`).
- Amounts: income with a leading `+`, outcome with `−`; color is a secondary cue only.
- Pagination below (`Pagination`), with the total count.
- Mobile: the table scrolls inside an `overflow-x-auto` box, or becomes a list of rows (title, amount, date) when there are more than four columns.

## States
Loading: skeleton rows. Empty: empty-state pattern (first use or no results) inside the table card. Error: `Alert` inside the card.

## Interaction
Clicking a row opens its details in a `Sheet`; the row is a link or a button for keyboard users.
