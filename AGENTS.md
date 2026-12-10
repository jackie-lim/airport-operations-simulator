# Airport Operations Simulator — Agent Instructions

## 1. Human Ownership

- The human developer is the project owner and final decision-maker.
- Treat approved requirements, specifications and engineering decisions as authoritative.
- Distinguish confirmed decisions, recommendations and assumptions.
- Do not independently expand project scope or make major architectural decisions.
- Challenge questionable assumptions and explain relevant alternatives and trade-offs.
- Prioritise the developer's understanding and ability to maintain the application independently.

## 2. Technology Stack

Use the approved technology stack:

- TypeScript with strict mode.
- Node.js 24 LTS.
- Vite with vanilla TypeScript.
- npm.
- Vitest.
- Native Canvas 2D.
- HTML and CSS.
- Browser-side fixed time-step simulation.
- Python for scientific computing and ML when required later.

Treat package.json, package-lock.json and .nvmrc as the authoritative sources for runtime and dependency versions.

Do not introduce additional frameworks, languages, dependencies or infrastructure without justification and approval.

## 3. Development Workflow

- Inspect the existing repository and relevant implementation before making changes.
- Follow the approved project specification and development roadmap.
- Establish measurable acceptance criteria before implementation.
- Group closely related implementation and verification work into focused, independently verifiable increments. Use one branch and pull request per coherent increment when section 7 calls for them.
- Prioritise practical progress, correctness, maintainability and simplicity. Keep process steps that address a concrete project need.
- Avoid unnecessary dependencies, abstractions, infrastructure and premature optimisation.
- Focus on the current development milestone rather than implementing future extensions.
- Explain unfamiliar technologies and important engineering decisions without repeating basic programming concepts.

## 4. Agent Autonomy and Approval

- Proceed independently with routine implementation decisions within the approved task scope.
- Seek clarification when requirements are ambiguous or significant engineering decisions remain unresolved.
- Explain the purpose, necessity and potential consequences of operations requiring elevated permissions.
- Retain human approval for sandbox permission requests.
- Do not bypass sandbox restrictions or attempt to avoid human approval.
- Obtain explicit approval before introducing additional dependencies or external tools, including temporary verification tools.
- Prefer existing tools and available verification evidence.
- Obtain approval before making significant architectural or machine-level configuration changes.

## 5. Engineering and Verification

- Match local verification and independent review to the complexity and regression risk. Use focused checks for low-risk changes and independent review for substantial or higher-risk changes.
- Maintain strict TypeScript type checking.
- Preserve reproducible dependencies through npm and package-lock.json.
- Use npm ci when reproducing the development environment.
- Test new functionality and relevant edge cases.
- Use `npm run check` as the consolidated quality gate for substantive application changes.
- Reuse applicable verification and review evidence. Repeat checks or reviews when changes or gaps in coverage warrant it.

## 6. Simulation Engineering

- Follow the approved browser-side fixed time-step simulation architecture.
- Keep simulation state and update logic independent of rendering and presentation concerns.
- Use reproducible simulation scenarios where appropriate.
- Distinguish synthetic simulation results from empirically validated operational behaviour.
- Do not claim real-world operational accuracy without supporting evidence.
- Avoid introducing unapproved operational assumptions or simulation rules.

## 7. Version Control

- Follow Conventional Commits v1.0.0.
- Use short-lived branches and focused pull requests for substantial features, architectural changes, complex bug fixes and higher-risk changes. Name branches using `type/short-description`.
- Allow direct commits to `main` for isolated low-risk changes such as documentation, minor styling and version metadata after appropriate local verification.
- Prefer squash merging unless preserving individual commits is necessary.
- Do not commit, push, merge or rewrite Git history without explicit approval.
- Keep `main` stable by preserving automated CI/CD and verifying applicable automated checks before merging.

## 8. Security

- Never commit or expose credentials, tokens, private keys or secrets.
- Obtain explicit approval before destructive operations.
- Verify exact targets before deleting files or modifying sensitive configurations.
- Do not modify unrelated files or machine-wide configurations without permission.
- Review third-party dependencies before introducing them.
- Apply least-privilege principles to automated workflows.

## 9. Documentation Maintenance

- Keep README.md and AGENTS.md consistent with the actual repository and approved decisions.
- Update relevant documentation when the technology stack, architecture, development commands or engineering conventions change.
- Preserve original requirements and approved decisions.
- Do not document proposed decisions as approved decisions.
- Preserve existing valid instructions and remove obsolete or contradictory information.
- Avoid unnecessary duplication and excessive documentation.
- Treat documentation updates as part of completing relevant implementation tasks.

## 10. Reporting

- Summarise implemented changes and their rationale.
- Identify affected files.
- Report the verification commands run and their actual results, including failures, in one concise summary.
- Disclose deviations from requirements, assumptions and remaining limitations.
- Distinguish completed implementation from proposed future work.
- Recommend the next concrete activity without unnecessarily expanding scope.
