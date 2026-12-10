// OK: lower feature through its public door
import { listWorkspaces } from "../workspaces/index";
// VIOLATION feature-private-from-feature
import { listWorkspaces as direct } from "../workspaces/service";
export const s = [listWorkspaces, direct];
