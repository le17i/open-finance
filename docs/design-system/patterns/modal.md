# Modals

Short, focused tasks or confirmations on top of the current page.

## Which one
| Need | Component | Example |
|---|---|---|
| Short form, 1 to 5 fields | `Dialog` (desktop) / `Drawer` (mobile) | Add a wallet, pay a bill |
| Destructive or irreversible confirmation | `AlertDialog` | Delete a transaction |
| Detail or edit beside the list | `Sheet` (right side) | Transaction details |

Longer flows use a page or the wizard pattern, never a modal with steps.

## Composition
- `DialogHeader` with `DialogTitle` and a one-line `DialogDescription`; body with the forms pattern; `DialogFooter` with Cancel (`variant="outline"`) and the primary action on the right.
- `AlertDialog`: the title names the object ("Delete 'Rent'?"), the description says what is lost; the confirm button uses `variant="destructive"` and names the action ("Delete").
- Responsive: one component that renders `Dialog` at `md` and up, `Drawer` below.

## Rules
- Submit pending: disable the primary button and show a spinner; keep the modal open on error with an inline `Alert`.
- On success: close, show a `toast` (Sonner) and update the page; focus returns to the trigger.
- Never open a modal from a modal.

## Accessibility
Focus goes to the first field (or to Cancel in an `AlertDialog`), Escape closes, focus is trapped and returned to the trigger.
