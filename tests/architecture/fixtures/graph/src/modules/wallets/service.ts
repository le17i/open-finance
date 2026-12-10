// OK: lower module through its public door
import { listWorkspaces } from "../workspaces/index";
// VIOLATION module-private-from-module
import { listWorkspaces as direct } from "../workspaces/service";
export const s = [listWorkspaces, direct];
