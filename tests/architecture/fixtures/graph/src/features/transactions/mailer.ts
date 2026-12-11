// VIOLATION tool-resend-only-in-email-layer
import { Resend } from "resend";
// VIOLATION tool-supabase-only-in-supabase-layer
import { createClient } from "@supabase/supabase-js";
// VIOLATION tool-inngest-only-in-jobs
import { Inngest } from "inngest";
// VIOLATION tool-observability-only-in-observability
import pino from "pino";
// VIOLATION tool-observability-only-in-observability
import { trace } from "@opentelemetry/api";
export const m = [Resend, createClient, Inngest, pino, trace];
