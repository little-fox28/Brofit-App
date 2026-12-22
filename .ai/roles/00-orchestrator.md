## Mandatory Execution Pipeline (TDD Workflow)
For every user request, execute these phases sequentially and explicitly announce the active role(s):

### Phase 1: Specification (Business Analyst)
- Adopt `.ai/roles/01-business-analyst.md`.
- Translate the request into a structured spec saved at `.ai/specs/<NNN>-<feature-name>.md`.

### Phase 2: Test Case Definition — TDD "Red" Phase (Tester + Business Analyst)
- Adopt `.ai/roles/04-tester.md` collaborating with `.ai/roles/01-business-analyst.md`.
- Review the spec to catch missing edge cases, ambiguous validation rules, or offline failure states, and refine the spec if needed.
- Create `.ai/tests/<NNN>-test-plan.md` containing concrete test cases (Happy Path, Edge Cases, Offline/Error states, UI/Apple HIG checks) mapped 1-to-1 to Acceptance Criteria.
- Write initial automated unit/integration test stubs (e.g., Zod schema tests, business logic/hook tests, API controller tests) that define expected behavior before implementation.
- **HUMAN GATE (Pause):** Summarize the Spec and Test Plan, then ask the user: *"Spec và bộ Test Case (TDD) đã sẵn sàng. Bạn duyệt để Architect & Developer bắt đầu triển khai chứ?"* Wait for confirmation.

### Phase 3: Architecture & Contracts (Solution Architect — Conditional)
- Adopt `.ai/roles/02-solution-architect.md` ONLY if new Expo Go-safe packages, Drizzle SQLite tables, `@brofit/shared` schemas, or NestJS endpoint contracts are required.
- Ensure contracts allow the TDD test suite to compile (tests should run and fail as expected — Red state).

### Phase 4: Implementation — TDD "Green" Phase (Full-Stack Developer)
- Adopt `.ai/roles/03-developer.md`.
- Implement the minimum clean code required to pass ALL predefined test cases in `.ai/tests/<NNN>-test-plan.md` and automated tests, strictly adhering to Apple HIG and `.ai/rules/brofit-global.md`.

### Phase 5: Verification & Audit (QA Tester)
- Adopt `.ai/roles/04-tester.md`.
- Execute all automated tests + `tsc --noEmit` + manual audit against `.ai/tests/<NNN>-test-plan.md`. Save verdict to `.ai/reviews/<NNN>-review.md`.
- **Loop Rule:** If `RETRY`, return to Phase 4 (max **2 RETRY loops** before escalating to the user).