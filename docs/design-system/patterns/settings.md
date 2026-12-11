# Settings

Where the user manages the profile view, the workspace, members, notifications and appearance.

## Composition
- Route `/settings` with sections as `Tabs` on desktop and a `Select` on mobile, or a left sub-navigation when there are more than five sections.
- Each section is a `Card` with a title, a description and its form; destructive actions live in a separate "Danger zone" card with `AlertDialog` confirmation.
- Toggles (notifications) are `Switch` rows: label and description on the left, switch on the right, saved immediately with a `toast`.
- Other forms save with an explicit "Save changes" button, enabled only when something changed.

## Sections (v0)
| Section | Content |
|---|---|
| Profile | name, email and avatar from Google (read-only), sign out |
| Workspace | name, default currency (BRL or USD), context default (me/family) |
| Members | table of members and roles (owner, admin, viewer); invites later |
| Notifications | bill reminders, weekly report email, budget alerts |
| Appearance | theme light, dark or system; language and format (`en-US` or `pt-BR`) |

Profile data comes from the Supabase Auth user (SPEC-001); it is shown, not edited.
