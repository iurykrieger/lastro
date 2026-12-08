// How a stage of a checklist looks (P-021): pure, so Node runs it as is for the proofs in .lastro/.
export type StepState = "done" | "current" | "todo";

/** Passed (green), running (yellow), waiting (gray), or where a closed subject stopped (gray, "closed here"). */
export type StepLook = "passed" | "running" | "waiting" | "stopped";

/** A step's look: the last step, once reached, has passed, since nothing runs after it. */
export function lookOf(state: StepState, last: boolean, closed: boolean): StepLook {
  if (state === "done") return "passed";
  if (state === "todo") return "waiting";
  if (closed) return "stopped";
  return last ? "passed" : "running";
}

/** The line below a step: green once the next step is reached, gray before; none under the last step. */
export function lineBelow(next: StepState | undefined): "green" | "gray" | "none" {
  if (next === undefined) return "none";
  return next === "todo" ? "gray" : "green";
}
