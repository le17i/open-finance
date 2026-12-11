// OK: the jobs layer is the only importer of the inngest client outside job code
import { Inngest } from "inngest";
export const client = Inngest;
