// OK: observability is the only importer of pino and OpenTelemetry
import pino from "pino";
import { trace } from "@opentelemetry/api";
export const logger = [pino, trace];
