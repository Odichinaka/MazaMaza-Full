// Nigerian mobile numbers as people type them, and as the app shows them.

/** "0803 000 0000", "803 000 0000" or "+234 803 000 0000" → the 10 digits after +234. */
export const localDigits = (v: string) => v.replace(/\D/g, "").replace(/^234/, "").replace(/^0/, "").slice(0, 10);

/** "8030000000" → "803 000 0000", also while it's still being typed. */
export const spacedDigits = (d: string) => [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" ");

/** Whether these 10 digits are a Nigerian mobile number. */
export const isMobile = (d: string) => /^[789]\d{9}$/.test(d);

/** "8030000000" → "+234 803 000 0000", the form the app saves and shows. */
export const fullPhone = (d: string) => `+234 ${spacedDigits(d)}`;
