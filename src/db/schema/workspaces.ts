import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import type { CurrencyCode } from "@/lib/money"

/** Workspace that owns the user data (ADR-0001, section 4.1). */
export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    // Domain public.currency_code over text (ADR-0003); Postgres enforces the list.
    defaultCurrency: text("default_currency")
      .$type<CurrencyCode>()
      .notNull()
      .default("BRL"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "workspaces_name_check",
      sql`char_length(${t.name}) between 1 and 80`
    ),
  ]
)

/** Membership of an auth user in a workspace, with one role. */
export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    // References auth.users(id), which Drizzle does not model; the database enforces it.
    userId: uuid("user_id").notNull(),
    role: text("role", { enum: ["owner", "admin", "viewer"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workspace_members_workspace_id_user_id_key").on(
      t.workspaceId,
      t.userId
    ),
    index("workspace_members_user_id_idx").on(t.userId),
    check(
      "workspace_members_role_check",
      sql`${t.role} in ('owner', 'admin', 'viewer')`
    ),
  ]
)
