# Onboarding and wizards

A guided sequence of short steps for a task that needs several decisions in order: first-run onboarding, adding a credit card with statement days, creating a budget.

## When to use
Three to five steps, each with one decision. One decision fits a dialog (see `modal.md`); a long single form fits a page form (see `forms.md`).

## Composition
- Layout: centered `Card` (`max-w-xl`) for onboarding; inside the app shell, the content column for other wizards.
- Progress: a step list at the top ("Step 2 of 4" text plus a row of step labels; the current one bold with `aria-current="step"`). A `Progress` bar is optional and never the only cue.
- Body: one `form` per step with the forms pattern.
- Footer: `Button variant="ghost"` Back (hidden on step 1), `Button` Continue (Finish on the last step). Skippable steps get a `Button variant="link"` "Skip for now".
- Last step: a summary of the choices with "Edit" links back to each step.

## States
- Validation errors keep the user on the step, focus the first invalid field.
- Leaving mid-way: data is kept for the session; on return the wizard resumes at the step it stopped.
- Finish pending: Finish shows a spinner and is disabled; on error, an `Alert` on the summary step.

## Onboarding (first run)
1. Welcome: the workspace is ready; choose the default currency (BRL or USD).
2. Add your first bank account (name, institution, opening balance); skippable.
3. Done: what to do next (add a card, import transactions, set a budget) as links.

## Accessibility
Move focus to the step heading on each step change; announce "Step N of M".
