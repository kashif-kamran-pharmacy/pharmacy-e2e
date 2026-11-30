// Fresh values for every created record, so runs can share one database without clashing.
const letters = "abcdefghijklmnopqrstuvwxyz";
export const id = (n = 5) => Array.from({ length: n }, () => letters[Math.floor(Math.random() * 26)]).join("");
export const unique = (base: string) => `${base} ${id()}`;
// A US number in the 555 fictional range.
export const phone = () => `555${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
