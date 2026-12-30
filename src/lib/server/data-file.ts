import path from "node:path";

/**
 * A file in the project's data folder. The live server runs from the folder that holds it. `next dev` can be started from
 * somewhere else (a preview pane, say), so next.config.ts, which knows where the project is, sets DATA_DIR then.
 */
export const dataFile = (...parts: string[]) => path.join(process.env.DATA_DIR || path.join(process.cwd(), "data"), ...parts);
