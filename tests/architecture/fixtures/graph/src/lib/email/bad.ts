// VIOLATION lib-layer-server-access
import { listWorkspaces } from "../../features/workspaces/index";
// VIOLATION lib-layer-server-access
import { logger } from "../../server/observability/logger";
export const bad = [listWorkspaces, logger];
