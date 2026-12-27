/** Whether a feature file holds exactly the fields Lastro writes; "language" is there only when its texts are not in en-US (P-022). */
export function knownFeatureFields(feature: Record<string, unknown>): boolean {
  return Object.keys(feature).filter((k) => k !== "language").sort().join() === "description,history,id,name,slug";
}
