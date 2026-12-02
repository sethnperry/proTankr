// lib/issues/tripContext.ts
//
// The driver's trip, in a few words, kept where a problem report can read it from any screen.
// The Driver Dashboard sets it; nothing else needs to know.

let current: Record<string, unknown> | null = null;
export const setIssueTripContext = (c: Record<string, unknown> | null) => { current = c; };
export const getIssueTripContext = () => current;
