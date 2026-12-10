// VIOLATION no-circular
import { b } from "./b";
export const a = () => b;
