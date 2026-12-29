package lastro

// The receipt: what was proved, what was trusted, what is only evidenced, and
// where proof stops. Meant to be pasted into a pull request.

// RenderReceipt renders the report as Markdown. plan is optional (nil).
func RenderReceipt(report VerificationReport, plan *ProofPlan) string {
	return rust[string]("renderReceipt", report, plan)
}
