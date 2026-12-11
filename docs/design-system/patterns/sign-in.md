# Sign-in

The only way into the app: Google through Supabase Auth (SPEC-001). Signing in for the first time creates the workspace and starts onboarding.

## Composition
- Centered `Card` (`max-w-sm`) on `bg-muted`: logo and product name, one sentence, a full-width `Button variant="outline"` "Continue with Google" with the Google mark, and a muted line linking the terms and privacy pages.
- Pending: the button shows a `Spinner` and is disabled while the redirect starts.
- Error (cancelled or failed): an `Alert variant="destructive"` above the button with a plain message and the button enabled again.

## Rules
- No email or password fields; there is no other provider.
- After sign-in: a new user goes to onboarding, a returning user to the last page or the dashboard.
