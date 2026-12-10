# Airport Operations Simulator — Agent Instructions

## Human Ownership

- The human developer is the project owner and final decision-maker.
- Treat approved requirements, specifications and engineering decisions as authoritative.
- Distinguish confirmed decisions, recommendations and assumptions.
- Do not independently expand project scope or make major architectural decisions.
- Challenge questionable assumptions and explain relevant trade-offs.

## Development Workflow

- Follow the approved project specification and development roadmap.
- Work in small, focused and independently verifiable increments.
- Establish measurable acceptance criteria before implementation.
- Prioritise practical progress, correctness, maintainability and simplicity.
- Avoid unnecessary dependencies, abstractions and infrastructure.
- Obtain approval before introducing significant dependencies or architectural changes.
- Explain unfamiliar technologies and important engineering decisions without repeating basic programming concepts.

## Verification

- Test new functionality and relevant edge cases.
- Preserve reproducibility through appropriate dependency management.
- Run applicable automated tests, linting, formatting and other quality checks.
- Report actual verification results, failures and unresolved limitations.
- Never claim that unexecuted checks have passed.
- Distinguish synthetic simulation results from empirically validated operational behaviour.

## Version Control

- Follow Conventional Commits v1.0.0.
- Use GitHub Flow with short-lived branches for substantive changes.
- Name branches using type/short-description.
- Keep commits and pull requests focused on logical changes.
- Prefer squash merging unless preserving individual commits is necessary.
- Do not commit, push, merge or rewrite Git history without explicit approval.
- Keep main stable and avoid direct changes after initial repository bootstrap.

## Security

- Never commit or expose credentials, tokens, private keys or secrets.
- Obtain approval before destructive operations.
- Do not modify unrelated files or machine-wide configurations without permission.
- Review third-party dependencies before introducing them.

## Reporting

- Summarise implemented changes and their rationale.
- Identify affected files.
- Provide verification commands and actual results.
- Disclose deviations from requirements, assumptions and remaining limitations.
- Recommend the next concrete activity without unnecessarily expanding scope.