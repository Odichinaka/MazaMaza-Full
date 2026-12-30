// What we accept as a driver's document. Shared by the form and the server.

/** The documents that are files. The selfie is a live check, and its photo is never kept. */
export const FILE_KEYS = ["nin", "licence", "vehicle_papers", "vehicle_photo"] as const;
/** Photos are shrunk to well under this on the phone; it's PDFs that can reach it. */
export const MAX_FILE_BYTES = 3_000_000;
