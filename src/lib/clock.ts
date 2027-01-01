/** The server clock. Tests can replace it; nothing else should. */
let source: () => Date = () => new Date();
export const now = () => source();
export function setClock(fn: (() => Date) | null) { source = fn ?? (() => new Date()); }
