# Forms

Every form, in a page, a modal or a wizard step.

## Composition
- shadcn `Field` components (`FieldSet`, `FieldLegend`, `FieldGroup`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`) with `Input`, `Select`, `RadioGroup`, `Switch`, `Checkbox`, `Textarea`.
- Money: `InputGroup` with the currency code as an addon, numeric keyboard (`inputMode="decimal"`), right-aligned, `tabular-nums`; converted to minor units before it leaves the form.
- Dates: `Popover` + `Calendar` with the date shown in the user's locale; due days of a card are a `Select` of 1 to 31.
- Choice of 2 to 4 options with meaning (scope individual/family, income/outcome): `RadioGroup` as cards or `ToggleGroup`; more options: `Select`; long lists: `Combobox`.
- Layout with Tailwind: one column (`grid gap-4`), two columns at `md` only for short related fields (`md:grid-cols-2`).

## Validation
- The same Zod schema the Server Action uses (`react-hook-form` + `zodResolver`).
- Errors show on blur after the first edit and on submit; the message says how to fix it ("Enter an amount greater than zero").
- On submit with errors, focus the first invalid field; server errors show in an `Alert` above the actions.

## Actions
Primary button at the end, labeled with the verb ("Add wallet", not "Submit"); Cancel as `variant="outline"`. Pending: disabled with a spinner.
