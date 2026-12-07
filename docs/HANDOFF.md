# AdaAI Engineering Handoff Standard

## Purpose
Every implementation step must be independently resumable by another developer, IDE, agent, or AI without relying on chat history or undocumented assumptions.

## Mandatory rule
A work item is not complete until its code, verification evidence, and handoff record are committed to the active feature branch. If work is interrupted, create or update the handoff before stopping. Never claim a check passed unless its command and result are recorded.

## Required handoff locations
- `docs/handoff/ACTIVE.md`: the single source of truth for the next person continuing work.
- `docs/handoff/records/`: immutable or dated handoff snapshots for completed milestones.
- `docs/HANDOFF_TEMPLATE.md`: copy-ready template.

Keep ACTIVE.md concise and current. Link to relevant records, issues, commits, files, and CI runs.

## Required handoff contents
1. **Work identity** — date/time (UTC), work item, owner/agent, branch, base/head commit.
2. **Objective and scope** — what was intended; what is explicitly out of scope.
3. **Changes made** — files/components changed and the reason for each.
4. **Decisions and assumptions** — confirmed facts separated from assumptions; unresolved questions clearly marked.
5. **Verification** — exact commands, environment, results, CI run URL/status; list checks not run.
6. **Known issues / risks** — defects, security concerns, limitations, flaky tests, and operational risks.
7. **Current state** — completed, in progress, blocked; do not imply partial work is complete.
8. **Next actions** — ordered, small, actionable tasks with acceptance criteria.
9. **How to resume** — setup commands, required services/secrets (names only; never values), test commands, relevant paths.
10. **Handoff instruction** — one short prompt another developer/AI can use to continue safely.

## Lifecycle
### Start of each work item
- Read `docs/handoff/ACTIVE.md`, relevant records, project docs, and current branch state.
- Verify repository and branch head before editing.
- Confirm scope and acceptance criteria; avoid overwriting concurrent changes.

### During implementation
- Keep the active handoff accurate when scope, decisions, or blockers change.
- Record meaningful commits and test evidence as they happen.
- Do not place credentials, tokens, personal data, or production secrets in handoff files.

### At completion or interruption
- Update `docs/handoff/ACTIVE.md` with the exact continuation point.
- Add a dated snapshot under `docs/handoff/records/` for a completed milestone or material interruption.
- Commit code and handoff together where practical; otherwise ensure the handoff commit references the code commit.
- Report the branch, commit SHA, CI status, and next action to the user.

## Quality gate (Definition of Done)
- [ ] Acceptance criteria addressed or remaining gaps explicitly listed.
- [ ] Code changes committed to the intended branch.
- [ ] Relevant tests/checks run; exact results recorded.
- [ ] Security, migration, and rollback implications considered.
- [ ] ACTIVE handoff updated with exact next step.
- [ ] No secrets or unsupported claims included.

## Rules for successor agents
- Treat repository files and verified CI output as source of truth, not chat summaries.
- Re-check branch and working state before making changes.
- Do not repeat completed work unless verification shows it is needed.
- Do not merge to the default branch, create a PR, deploy, or alter production without explicit authorization.
- If information is missing or contradictory, stop and ask rather than inventing details.
