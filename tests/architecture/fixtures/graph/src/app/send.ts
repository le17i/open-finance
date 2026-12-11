// VIOLATION tool-supabase-only-in-supabase-layer
import { createBrowserClient } from "@supabase/ssr";
export const s = createBrowserClient;
