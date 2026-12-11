// OK: the supabase layer is the only importer of @supabase/*
import { createServerClient } from "@supabase/ssr";
export const client = createServerClient;
