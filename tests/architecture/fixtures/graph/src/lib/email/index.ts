// OK: a layer may read env and the logger's public door
import { env } from "../../server/env";
import { createLogger } from "../../server/observability/index";
export const sendMail = [env, createLogger];
