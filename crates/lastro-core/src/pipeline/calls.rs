//! Every function an SDK gives, by name. The SDKs hold the types and the names; what a function does is here, once, so
//! the same call gives the same answer in every language.
//!
//! Arguments come in order and one left out reads as null. A result that is null means there is none.

use super::ask::Ask;
use super::{artifact, ask, bundle, catalog, chat, demonstrate, derive, ids, language, lifecycle, notation, proposal, prove, snapshots, summary, survey, Fail};
use crate::domain::{enumerate, space_size, Domain, Table};
use crate::js::{self, canonical, hash_of, json, trim, Get, Set, J};
use crate::lsl::{self, Ctx, Defs, Env, Expr};
use crate::machine::{MachineClause, MachineModel};
use crate::smt::clause_script;
use crate::terms::Unsupported;
use crate::verify::Options;

pub(crate) struct Args(pub Vec<J>);

impl Args {
    pub fn j(&self, i: usize) -> &J {
        static NONE: J = J::Null;
        self.0.get(i).unwrap_or(&NONE)
    }
    pub fn s(&self, i: usize) -> &str {
        self.j(i).as_str().unwrap_or("")
    }
    pub fn list(&self, i: usize) -> &[J] {
        self.j(i).as_array().map(Vec::as_slice).unwrap_or(&[])
    }
    pub fn strs(&self, i: usize) -> Vec<String> {
        texts(self.j(i))
    }
    fn read<T: serde::de::DeserializeOwned>(&self, i: usize) -> Fail<T> {
        serde_json::from_value(self.j(i).clone()).map_err(|e| format!("argument {}: {e}", i + 1))
    }
    fn expr(&self, i: usize) -> Fail<Expr> {
        notation::parse(self.j(i))
    }
}

fn texts(l: &J) -> Vec<String> {
    l.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect()
}

fn env(v: &J) -> Env {
    serde_json::from_value(v.clone()).unwrap_or_default()
}

fn defs(v: &J) -> Fail<Defs> {
    if v.is_null() { Ok(Defs::new()) } else { serde_json::from_value(v.clone()).map_err(|e| format!("defs: {e}")) }
}

fn table(v: &J) -> Fail<Table> {
    if v.is_null() { Ok(Table::new()) } else { serde_json::from_value(v.clone()).map_err(|e| format!("a domain: {e}")) }
}

fn asked(a: Ask) -> J {
    json!({ "step": a.step, "system": a.system, "user": a.user, "schema": a.schema() })
}

/// What an extraction is told besides its answer: `{slug?, prose, submittedBy, features, policy, models?}`.
fn extraction(i: &J) -> proposal::Extraction<'_> {
    proposal::Extraction { slug: i.at("slug").as_str(), prose: i.s("prose"), submitted_by: i.s("submittedBy"), features: i.list("features"), policy: i.at("policy"), models: i.at("models") }
}

fn told(i: &J) -> survey::Survey<'_> {
    let config = i.at("config");
    survey::Survey { slug: i.at("slug").as_str(), digest: i.at("digest"), submitted_by: i.s("submittedBy"), features: i.list("features"), policy: i.at("policy"), models: config.at("models"), subjects: config.at("subjects") }
}

/// A proposal with its views' warnings.
fn warned(make: impl FnOnce(&mut Vec<String>) -> Fail<J>) -> Fail<J> {
    let mut warnings = vec![];
    let p = make(&mut warnings)?;
    Ok(json!({ "proposal": p, "warnings": warnings }))
}

/// One action `{type, ...}` of a person's review of a proposal, its texts as they were written. Nothing is settled
/// until `reviewed`.
pub fn review(p: &J, by: &str, a: &J) -> Fail<J> {
    let mut r = proposal::Review::new(p, by)?;
    // The agent is the intents' author: it answers a thread under its own name, and nothing else.
    if proposal::is_agent(by) && !["", "reply"].contains(&a.s("type")) {
        return Err(format!("{by} is an agent's name: an agent only replies to a comment; intents are reviewed by people"));
    }
    match a.s("type") {
        "" => {}
        "approve" => r.approve(&a.strs("intents"))?,
        "approve-all" => r.approve_all()?,
        "amend" => {
            let patch = proposal::Patch {
                replaces: a.has("replaces").then(|| a.list("replaces").to_vec()),
                provability: a.at("provability").as_str().map(String::from),
                beyond_proof_reason: a.at("beyondProofReason").as_str().map(String::from),
                kinds: a.has("kinds").then(|| a.strs("kinds")),
                drop: a.strs("drop"),
            };
            r.amend(a.s("intent"), a.s("description"), patch, a.at("note").as_str())?;
        }
        "reject" => r.reject(a.s("intent"), a.s("note"))?,
        "answer" => r.answer(a.s("decision"), a.at("option").as_i64().unwrap_or(-1))?,
        "comment" => r.comment(a.s("on"), a.s("text"), a.s("kind"))?,
        "reply" => r.reply(a.s("thread"), a.s("text"))?,
        "resolve" => r.resolve(a.s("thread"))?,
        "rewrite" => r.rewrite_after(a.s("feature"), a.s("after"), a.at("name").as_str())?,
        "signoff" => r.sign_off(a.s("intent"), &a.strs("references"))?,
        "request-changes" => r.request_changes(a.s("intent"), a.s("note"))?,
        "accept" => r.accept(a.s("change"))?,
        "reference" => r.reference(a.s("reference"))?,
        t => return Err(format!("unknown action {t}")),
    }
    Ok(r.p)
}

/// The proofs of a run, each with its place, and what is known of them without running code.
fn run_of(set: &[prove::Listed], models: &J, subjects: &[String]) -> J {
    let w = prove::work(set, models, subjects);
    let proofs: Vec<J> = set.iter().map(|(x, role)| json!({ "proof": x, "role": role })).collect();
    let pairs: Vec<J> = w.pairs.iter().map(|p| json!({ "model": p.model, "subject": p.subject, "proofs": p.proofs })).collect();
    json!({ "proofs": proofs, "driven": w.driven, "pairs": pairs, "known": w.known })
}

/// What one intent's reviewer looks at: its feature in the map, the state machines, the snapshots and their
/// comparison, and the verdicts.
fn evidence(p: &J, id: &str, features: &[J]) -> Fail<J> {
    let it = ids::intent(p, id).ok_or(format!("Unknown intent {id}"))?;
    let (iid, feature) = (it.s("id"), it.s("feature"));
    let live = p.list("features");
    let put = |mut f: J, c: &J| {
        for k in ["surfaces", "dependsOn"] {
            f.drop_key(k);
            f = f.with_if(c.has(k), k, c.at(k).clone());
        }
        f
    };
    let changed = |f: &J| live.iter().find(|c| c["feature"] == f["slug"] && c.s("change") == "modify").map_or_else(|| f.clone(), |c| put(f.clone(), c));
    let added = live.iter().filter(|c| c.s("change") == "add").map(|c| put(json!({ "slug": c["slug"], "name": c["name"] }), c));
    let linked: Vec<J> = features.iter().map(changed).chain(added).collect();
    let gone: Vec<String> = live.iter().filter(|c| c.s("change") == "remove").map(|c| c.s("feature").into()).collect();
    let (map, problem) = match catalog::feature_map(&linked, &gone) {
        Err(e) => (J::Null, e),
        Ok(m) => match m.list("features").iter().find(|f| f.s("slug") == feature) {
            None => (J::Null, format!("{feature} is removed by {}", p.s("slug"))),
            Some(entry) => {
                let on: Vec<String> = proposal::affects_of(it).iter().map(|a| a.s("feature").into()).collect();
                (json!({ "entry": entry, "affected": catalog::affected_by(&m, &on) }), String::new())
            }
        },
    };
    let mut models: Vec<&str> = p.list("proofs").iter().filter(|x| x.s("intent") == iid && x.at("check").s("kind") == "machine").map(|x| x.s("model")).collect();
    models.sort();
    models.dedup();
    let charts: Vec<J> = models.iter().filter(|m| p.at("statecharts").has(m)).map(|m| json!({ "model": m, "mermaid": p["statecharts"][*m] })).collect();
    let shots = |side: &str| p.list("snapshots").iter().filter(|s| s.s("intent") == iid && s.s("side") == side).cloned().collect::<Vec<_>>();
    let view = |c: &J| match c.s("kind") {
        "screen" => "images",
        "examples" => "rows",
        _ => "diff",
    };
    let compared: Vec<J> = p.list("comparisons").iter().filter(|c| c.s("intent") == iid).map(|c| c.clone().with("view", view(c))).collect();
    let verdict = |o: &J| {
        json!({ "proof": o["proof"], "verdict": o["verdict"], "passed": o["passed"] })
            .with_if(o.s("verdict") == "violated" && o.has("counterexample"), "counterexample", o.at("counterexample").clone())
    };
    let verdicts: Vec<J> = p.at("lastRun").list("outcomes").iter().filter(|o| o.s("role") == "proposal" && o.s("intent") == iid).map(verdict).collect();
    Ok(json!({ "intent": iid, "feature": feature, "map": map })
        .with_if(!problem.is_empty(), "mapError", problem)
        .with("statecharts", charts)
        .with("before", shots("before"))
        .with("after", shots("after"))
        .with("comparisons", compared)
        .with("verdicts", verdicts))
}

/// Calls the function `name`.
pub fn call(name: &str, args: Vec<J>) -> Fail<J> {
    let a = Args(args);
    Ok(match name {
        // Values
        "canonicalJson" => canonical(a.j(0)).into(),
        "hashOf" => hash_of(a.j(0)).into(),
        // The text, or bytes in base64.
        "sha256" if a.s(1) == "base64" => js::sha256_hex(bundle::decode(a.s(0)).ok_or("not base64")?).into(),
        "sha256" => js::sha256_hex(a.s(0)).into(),

        // LSL
        "evaluate" => {
            let c = a.j(1);
            let (input, output, defs) = (env(c.at("input")), env(c.at("output")), defs(c.at("defs"))?);
            json!(lsl::eval(&a.expr(0)?, &Ctx { input: &input, output: &output, defs: &defs }, &env(a.j(2))).map_err(|e| e.to_string())?)
        }
        "holds" => {
            let c = a.j(1);
            let (input, output, defs) = (env(c.at("input")), env(c.at("output")), defs(c.at("defs"))?);
            lsl::holds(&a.expr(0)?, &Ctx { input: &input, output: &output, defs: &defs }).map_err(|e| e.to_string())?.into()
        }
        "validateExpr" => {
            let m = a.j(1);
            let (inputs, outputs, defs) = (table(m.at("inputs"))?, table(m.at("outputs"))?, defs(m.at("defs"))?);
            let locals = a.strs(2);
            let path = if a.s(3).is_empty() { "expr" } else { a.s(3) };
            match a.expr(0) {
                Ok(e) => lsl::validate_in(&e, &inputs, &outputs, &defs, path, &locals.iter().map(String::as_str).collect::<Vec<_>>()),
                Err(_) => lsl::problems(a.j(0), &inputs, &outputs, &defs, path),
            }
            .into()
        }
        "freeVars" => artifact::free_vars(&a.expr(0)?).into(),
        "show" => lsl::show(&a.expr(0)?).into(),
        "toSmtLib" => {
            let (m, c) = (a.j(0), a.j(1));
            let ensures = notation::parse(c.at("ensures"))?;
            let goal = if c.has("requires") { lsl::op(lsl::Op::Implies, vec![notation::parse(c.at("requires"))?, ensures]) } else { ensures };
            clause_script(&table(m.at("inputs"))?, &table(m.at("outputs"))?, &goal, &defs(m.at("defs"))?).map_err(|Unsupported(e)| e)?.into()
        }

        // Domains
        "domainSize" => json!(a.read::<Domain>(0)?.size()),
        "spaceSize" => json!(space_size(&table(a.j(0))?)),
        "enumerateSpace" => json!(enumerate(&table(a.j(0))?).ok_or("the space is infinite")?),
        "inDomain" => artifact::in_domain(a.j(0), &a.read::<Domain>(1)?).into(),

        // Notation
        "notationValue" => notation::any(a.j(0)).into(),
        "notationVar" => notation::variable(a.s(0), a.j(1)).into(),
        "notationExpr" => notation::expression(&a.expr(0)?, a.j(1)).into(),
        "conditionsOf" => json!(notation::conditions(&a.expr(0)?)),
        "conditionCount" => notation::condition_count(a.j(0)).into(),
        "scenarioLine" => notation::scenario_line(a.j(0), &a.expr(1)?, a.j(2)).into(),
        "renderProof" => notation::render(a.j(0), a.j(1))?,
        "conditionLines" => derive::condition_lines(a.j(0)).into(),
        "formalOf" => summary::formal_of(a.j(0)).into(),

        // Intent artifacts
        "createArtifact" => artifact::create(a.s(0), a.list(1), a.list(2), a.j(3))?,
        "openReview" => artifact::open(a.j(0)).map(|()| J::Null)?,
        "reviewArtifact" => artifact::review(a.j(0), a.s(1), a.j(2))?,
        "requiredApprovals" => artifact::required_approvals(a.j(0)).into(),
        "approvalCount" => artifact::approval_count(a.j(0)).into(),
        "pendingReview" => artifact::pending(a.j(0)).into(),
        "approve" => artifact::approve(a.j(0))?,
        "reopen" => artifact::reopen(a.j(0)),
        "isApproved" => artifact::is_approved(a.j(0)).into(),
        "approvedIntents" => artifact::approved_intents(a.j(0)).into(),
        "raiseDecisions" => artifact::raise(a.j(0), a.list(1)),
        "carryReview" => artifact::carry(a.j(0), a.j(1)),
        "extractAsk" => asked(artifact::extract_ask(a.s(0), a.s(1))),
        "artifactFromExtraction" => artifact::from_extraction(a.s(0), a.j(1))?,
        "deriveAsk" => asked(artifact::derive_ask(a.j(0), a.j(1))?),
        "planFromDerivation" => artifact::plan_from(a.j(0), a.j(1), a.j(2))?,
        "gapReviewAsk" => asked(artifact::gap_ask(a.j(0), a.j(1), a.s(2))),
        "checkPlan" => artifact::check_plan(a.j(0), a.j(1))?,
        "validatePlan" => artifact::validate_plan(a.j(0), a.j(1))?,
        "verificationReport" => artifact::report(a.j(0), a.j(1), a.j(2)),
        "explainRun" => artifact::explain(a.j(0), a.j(1), a.j(2))?.into(),
        "failuresOf" => artifact::failures(a.j(0), a.j(1)).into(),
        "specGapsOf" => artifact::spec_gaps(a.j(0)).into(),
        "agentFeedback" => artifact::feedback(a.j(0)).into(),
        "renderReceipt" => artifact::receipt(a.j(0), a.j(1))?.into(),

        // State machines
        "machineProblems" => a.read::<MachineModel>(0)?.problems().into(),
        "machineClauseProblems" => a.read::<MachineClause>(1)?.problems(&a.read::<MachineModel>(0)?).into(),
        "machineClauseOf" => derive::machine_clause(a.j(0).s("slug"), a.j(0).at("check")),

        "mermaidStatechart" => crate::chart::text_of(a.j(0)).into(),

        // Ids and slugs
        "isId" => ids::is_id(a.s(0)).into(),
        "itemOf" => ids::find(a.list(0), a.s(1), a.s(2)).cloned().unwrap_or(J::Null),
        "modernProposal" => ids::modern(a.j(0).clone()),

        // Proposals
        "readPolicy" => proposal::read_policy(a.j(0)),
        "anchor" => json!(proposal::anchor(a.s(0), a.s(1))),
        "baselineOf" => proposal::baseline_of(a.list(0)).into(),
        "affectsOf" => json!(proposal::affects_of(a.j(0))),
        "proposalFromExtraction" => warned(|w| proposal::from_extraction(&extraction(a.j(0)), a.j(1), w))?,
        "carryProposalReview" => proposal::carry_review(a.j(0), a.j(1)),
        "countedApprovals" => proposal::counted_approvals(a.j(0), a.j(1)).into(),
        "forwardIntents" => json!(proposal::forward_intents(a.j(0))),
        "liveChanges" => json!(proposal::live_changes(a.j(0))),
        "pendingProposal" => proposal::pending(a.j(0)).into(),
        "supersedesOf" => proposal::supersedes_of(a.j(0)).into(),
        "isProposalApproved" => proposal::is_approved(a.j(0)).into(),
        "judgmentIntents" => proposal::judgment_intents(a.j(0)).into(),
        "dueOf" => {
            let d = proposal::due_of(a.j(0));
            json!({ "signoffs": d.signoffs, "unexpected": d.unexpected, "changesRequested": d.changes_requested })
        }
        "reviewDue" => {
            let d = proposal::due(a.strs(0), a.list(1), a.list(2), a.j(3).as_u64().unwrap_or(1).max(1) as usize);
            json!({ "signoffs": d.signoffs, "unexpected": d.unexpected, "changesRequested": d.changes_requested })
        }
        "withStatus" => proposal::with_status(a.j(0).clone()),
        "isReviewStarted" => proposal::is_review_started(a.j(0)).into(),
        "proposalStage" => proposal::stage(a.j(0)),
        "stageLabel" => proposal::stage_label(a.s(0)).into(),
        "stageLine" => proposal::stage_line(a.j(0)).into(),
        "isAgentName" => proposal::is_agent(a.s(0)).into(),
        "review" => review(a.j(0), a.s(1), a.j(2))?,
        "reviewed" => proposal::Review::settled(a.j(0).clone()),
        "correctProblem" => proposal::correct_problem(a.j(0), a.s(1), a.s(2))?,
        "approveProposal" => proposal::approve(a.j(0), a.list(1))?,
        "proofsFromDerivation" => derive::proofs_from(a.j(0), a.list(1), a.j(2).at("models"), &a.j(2).strs("subjects"), a.j(3), &options(a.j(4))?)?,
        "blockingOf" => json!(proposal::blocking(a.j(0))),
        "waivableOf" => proposal::waivable(a.j(0)).into(),
        "waiveNotRun" => proposal::waive(a.j(0), a.s(1), a.s(2), a.s(3), a.s(4))?,
        "applyProposal" => {
            let x = proposal::apply(a.j(0), a.list(1), if a.s(2).is_empty() { "required" } else { a.s(2) })?;
            let (baseline, setup) = (proposal::baseline_of(&x.features), a.j(0).at("setup").clone());
            json!({ "proposal": x.proposal, "features": x.features, "written": x.written, "removed": x.removed, "baseline": baseline, "unpassed": x.unpassed }).with_if(!setup.is_null(), "setup", setup)
        }
        "proposalFeedback" => summary::feedback(a.j(0), a.list(1)).into(),
        "formalCoverage" => summary::coverage(a.j(0), a.j(1)),
        "appliedWithLines" => summary::applied_with(a.j(0)).into(),
        "summarizeProposal" => summary::summarize(a.j(0), a.list(1)),
        "summaryTexts" => summary::texts(a.s(0)),
        "renderProposalSummary" => summary::markdown(a.j(0), a.list(1), a.s(2)).into(),
        "proposalMarkdown" => summary::document(a.j(0)).into(),
        "proseOf" => summary::prose_of(a.s(0)).into(),
        "answered" => summary::answered(a.j(0)).into(),
        "intentEvidence" => evidence(a.j(0), a.s(1), a.list(2))?,

        // Runs
        "proposalRun" => run_of(&prove::listed(a.j(0), a.list(1))?, a.j(2), &a.strs(3)),
        "regressRun" => run_of(&prove::regressions(a.list(0)), a.j(1), &a.strs(2)),
        "featuresRun" => run_of(&prove::feature_set(a.list(0)), a.j(1), &a.strs(2)),
        "listedRun" => {
            let role = |r: &str| match r {
                "proposal" => "proposal",
                "superseded" => "superseded",
                "feature" => "feature",
                _ => "regression",
            };
            run_of(&a.list(0).iter().map(|x| (x.at("proof"), role(x.s("role")))).collect::<Vec<_>>(), a.j(1), &a.strs(2))
        }
        "proofFailure" => prove::failure(a.list(0)).into(),
        "outcome" => {
            let x = a.j(0);
            prove::outcome((x.at("proof"), "proposal"), a.j(1), a.j(2)).with("role", x["role"].clone())
        }
        "afterProposalRun" => prove::finish(a.j(0), a.list(1), a.list(2).to_vec(), a.j(3).clone()),
        "afterRegressRun" => prove::regress(a.list(0), a.list(1).to_vec()),
        "afterFeaturesRun" => prove::features_after(a.list(0), a.list(1).to_vec()),
        "reusedOf" => prove::reused(a.list(0)).into(),

        // Features
        "featureTargets" => derive::feature_targets(a.list(0), &a.strs(1))?.into(),
        "proofsFromFeatures" => derive::proofs_from_features(a.list(0), &a.strs(1), a.j(2).at("models"), &a.j(2).strs("subjects"), a.j(3))?,
        "isFeatureList" => derive::is_feature_list(a.s(0)).into(),
        "quoteTargets" => derive::quote_targets(a.list(0), a.list(1)).into(),
        "quotesFromAnswer" => derive::quotes_from(a.list(0), a.list(1), a.j(2))?,
        "featureMap" => catalog::feature_map(a.list(0), &a.strs(1))?,
        "affectedBy" => catalog::affected_by(a.j(0), &a.strs(1)).into(),
        "renderFeatureMap" => catalog::render_map(a.j(0), &a.strs(1)).into(),
        "surfaceProblems" => catalog::surface_problems(a.j(0)).into(),
        "mergeLinks" => {
            let c = a.j(1);
            let (surfaces, deps) = catalog::merge_links(a.j(0), c.list("addSurfaces"), &c.strs("removeSurfaces"), &c.strs("addDependsOn"), &c.strs("removeDependsOn"))?;
            json!({ "surfaces": surfaces, "dependsOn": deps })
        }
        "featureDiff" => catalog::feature_diff(a.s(0), a.s(1), a.list(2)).into(),
        "lineDiff" => catalog::line_diff(&a.strs(0), &a.strs(1)).into(),
        "sentences" => catalog::sentences(a.s(0)).into(),
        "requiredDemonstrations" => catalog::required_demonstrations(&a.strs(0)).into(),
        "checkView" => match catalog::check_view(a.j(0), a.j(1)) {
            Ok(v) => json!({ "view": v, "problems": [] }),
            Err(problems) => json!({ "problems": problems }),
        },
        "checkViews" => {
            let mut warnings = vec![];
            json!({ "views": catalog::check_views(a.s(0), a.list(1), a.j(2), &mut warnings), "warnings": warnings })
        }

        // What the AI is asked: `{step, system, user, schema}`
        "instructions" => {
            let i = ask::instructions(a.s(0))?;
            json!({ "step": i.step, "system": i.system, "schema": i.schema() })
        }
        "previousReviewedIntents" => ask::reviewed_intents(a.j(0)),
        "viewModels" => ask::view_models(a.j(0)),
        "proposeAsk" => asked(ask::propose(a.s(0), a.list(1), a.j(2), a.j(3))),
        "recombineAsk" => asked(ask::recombine(a.j(0), a.s(1), a.j(2).as_str())?),
        "deriveProofsAsk" => asked(ask::derive(a.j(0), a.list(1), a.j(2), &a.strs(3))),
        "deriveFeatureProofsAsk" => asked(ask::derive_features(&a.strs(0), a.list(1), a.j(2), &a.strs(3))),
        "quoteProofsAsk" => asked(ask::quotes(a.list(0))),
        "surveyAsk" => asked(survey::survey(a.j(0), a.list(1), a.list(2), a.j(3))),
        "surfacesAsk" => asked(survey::surfaces(a.j(0), a.list(1), a.list(2))),
        "demonstrateAsk" => asked(demonstrate::request(a.j(0), a.list(1), a.j(2), a.s(3) == "setup", a.list(4))),

        // Bootstrap
        "digestHash" => survey::digest_hash(a.j(0)).into(),
        "modelProblems" => survey::model_problems(a.s(0), a.j(1)).into(),
        "renderSurveyReport" => survey::report(a.j(0), a.j(1)).into(),
        "proposalFromSurvey" => warned(|w| survey::proposal(&told(a.j(0)), a.j(1), w))?,
        "proposalFromSurfaces" => survey::surfaces_proposal(&told(a.j(0)), a.j(1))?,
        "suggestScopes" => survey::suggest_scopes(a.j(0)).into(),

        // Demonstrations
        "demonstrateTargets" => {
            let only = a.strs(2);
            demonstrate::targets(a.j(0), a.j(1), a.j(2).is_array().then_some(&only)).into()
        }
        // The files are read by the host, which gives what each path has.
        "demonstrationGuides" => demonstrate::guides(a.list(0), a.s(1), &|path| a.j(2).at(path).as_str().map(String::from)).into(),
        "checkDemonstrations" => demonstrate::check(a.j(0), a.list(1), a.j(2))?,
        "mergeDemonstrations" => {
            let (set, setup) = demonstrate::merge(a.j(0), a.j(1), a.list(2), a.j(3));
            json!({ "set": set, "setup": setup })
        }
        "skipDemonstrations" => demonstrate::skip(a.j(0), a.j(1), &a.strs(2)),

        // Snapshots
        "snapshotKinds" => snapshots::kinds(a.j(0).list("surfaces"), a.j(0).filled("hasModel"), a.j(0).filled("hasData")).into(),
        "snapshotPath" => snapshots::path(a.s(0), a.s(1), a.s(2), a.j(3).is_object().then(|| (a.j(3).s("feature"), a.j(3).s("intent")))).into(),
        "flattenSchema" => {
            let mut out = json!({});
            snapshots::flatten_schema(a.j(0), a.s(1), &mut out);
            out
        }
        "flattenTables" => snapshots::flatten_tables(a.j(0)),
        "structuralDiff" => snapshots::structural_diff(a.j(0), a.j(1)).into(),
        "inferSchema" => snapshots::infer_schema(a.j(0)),
        "modelContract" => snapshots::model_contract(a.j(0)),
        "exampleInputs" => {
            let (inputs, whole) = snapshots::example_inputs(&a.read(0)?, &a.list(1).iter().map(env).collect::<Vec<_>>());
            json!({ "inputs": inputs, "wholeSpace": whole })
        }
        "changedRows" => snapshots::changed_rows(a.list(0).to_vec()).into(),
        "unexpectedChanges" => {
            let clauses: Vec<Option<Expr>> = a.list(1).iter().map(|c| notation::parse(c.at("requires")).ok()).collect();
            snapshots::unexpected(a.list(0), &clauses, a.j(2), a.j(3), a.j(4).as_u64().unwrap_or(1) as usize).into()
        }

        // Language and chat
        "isLanguageTag" => language::is_tag(a.s(0)).into(),
        "normalizeLanguage" => language::normalize(a.s(0)).into(),
        "resolveLanguage" => language::resolve(a.s(0)),
        "languageOf" => language::of(a.j(0)).into(),
        "withLanguage" => {
            let mut x = a.j(0).clone();
            language::put(&mut x, a.s(1));
            x
        }
        "recordTranslatedRead" => language::record_read(a.j(0), a.j(1).s("by"), a.j(1).s("from"), a.j(1).s("to")),
        "languageSystem" => language::instructions(a.s(0), a.s(1)).into(),
        "localizeMessage" => language::message(a.s(0), a.s(1)).into(),
        "localizeBody" => language::body(a.s(0), a.j(1).clone()),
        "approvesEverything" => chat::approves_everything(a.s(0)).into(),
        "citesItem" => chat::cites_item(a.j(0), a.s(1), a.s(2)).into(),
        "recordChatAnswer" => {
            let x = a.j(1);
            chat::record(a.j(0), x.s("by"), x.s("action"), &x.strs("targets"), x.s("phrase"), x.s("at"))?
        }

        // Lifecycle
        "draftSlug" => lifecycle::draft_slug(a.s(0), a.s(1)).into(),
        "draftProposal" => {
            let i = a.j(0);
            lifecycle::draft(i.s("prose"), i.s("slug"), i.s("submittedBy"), i.list("features"), i.at("policy"), i.at("previous"))?
        }
        "linkPullRequests" => lifecycle::link(a.j(0), &a.strs(1), a.j(2).as_str())?,
        "isSealed" => lifecycle::is_sealed(a.j(0)).into(),
        "isMutable" => lifecycle::is_mutable(a.j(0)).into(),
        "withRevision" => lifecycle::with_revision(a.j(0), a.j(1), a.s(2)),
        "revisionOf" => lifecycle::revision(a.j(0)).into(),
        "unapplyProposal" => {
            let x = lifecycle::unapply(a.j(0), a.list(1))?;
            json!({ "proposal": x.proposal, "features": x.features, "written": x.written, "removed": x.removed })
        }

        // Sharing a proposal between computers; the bytes of its files in base64
        "bundleHash" => bundle::hash(a.j(0)).into(),
        "bundleText" => bundle::text(a.j(0)).into(),
        "buildBundle" => {
            let read = |f: &J| bundle::decode(f.s("base64")).map(|bytes| bundle::File { path: f.s("path").into(), bytes }).ok_or(format!("{}: not base64", f.s("path")));
            bundle::build(a.j(0), a.list(1).iter().map(read).collect::<Fail<Vec<_>>>()?)?
        }
        "checkBundle" => {
            let (p, files) = bundle::check(a.j(0), a.list(1), a.j(2), a.j(3) == &json!(true))?;
            json!({ "proposal": p, "files": files.iter().map(|f| json!({ "path": f.path, "base64": bundle::encode(&f.bytes) })).collect::<Vec<_>>() })
        }
        _ => return Err(format!("no function {}", trim(name))),
    })
}

fn options(v: &J) -> Fail<Options> {
    if v.is_null() { Ok(Options::default()) } else { serde_json::from_value(v.clone()).map_err(|e| format!("options: {e}")) }
}
