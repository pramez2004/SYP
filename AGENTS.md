# Chaad Baad engineering instructions

Chaad Baad (चाडबाड) is a bilingual Nepali cultural and religious lifestyle platform. `backend/` serves Django/DRF APIs backed by PostgreSQL. `mobile/` is an Expo React Native TypeScript client. Groq complements database retrieval and deterministic domain logic. Read [project context](docs/engineering/project-context.md) for the product and code map.

## Authority and preflight

1. Follow platform constraints and the Product Owner's current instructions, then the approved task and applicable accepted decisions. Use this file and the linked standards for execution defaults. Use code, configuration, and recorded results to establish actual behavior. Sprint records and past audits are historical evidence. Escalate disagreements between requirements, decisions, and observed behavior.
2. Run `git branch --show-current`, `git rev-parse HEAD`, and `git status --short --branch --untracked-files=all`. Inspect the relevant diff, nested instructions, and expected write paths. Work only on `main`. If the checkout is elsewhere, stop and report it. Preserve existing changes and historical branches. Leave commit and push to explicit Product Owner authorization. History rewriting and force pushes are prohibited.
3. Identify the task ID, assigned role, permitted paths, and workflow level. Explicitly open the role file below and the applicable standards before acting. Read the [workflow](docs/engineering/development-workflow.md) and [definition of done](docs/engineering/definition-of-done.md) for every task. Use [coding](docs/engineering/coding-standards.md), [security](docs/engineering/security-standards.md), and [testing](docs/engineering/testing-standards.md) as applicable. Reopen relevant instructions when scope changes.

## Role routing

| Assignment | Role file |
| --- | --- |
| Planning and coordination | [Technical Lead](docs/engineering/roles/technical-lead.md) |
| Requirements and product analysis | [Business Analyst](docs/engineering/roles/business-analyst.md) |
| Architecture and contracts | [Solution Architect](docs/engineering/roles/architect.md) |
| Interaction and accessibility | [UI/UX Designer](docs/engineering/roles/ui-ux-designer.md) |
| Django, DRF, and data | [Backend Engineer](docs/engineering/roles/backend-engineer.md) |
| Expo and React Native | [Mobile Engineer](docs/engineering/roles/mobile-engineer.md) |
| Retrieval, Groq, and calculations | [AI/ML Engineer](docs/engineering/roles/ai-ml-engineer.md) |
| Independent verification | [QA Engineer](docs/engineering/roles/qa-engineer.md) |
| Threat analysis and security review | [Security Engineer](docs/engineering/roles/security-engineer.md) |
| Independent diff review | [Code Reviewer](docs/engineering/roles/code-reviewer.md) |
| CI/CD and operations | [DevOps Engineer](docs/engineering/roles/devops-engineer.md) |
| Technical and academic records | [Technical Writer](docs/engineering/roles/technical-writer.md) |

When delegation is assigned, select the named project specialist if the session exposes it. If named selection is unavailable, delegate to a generic subagent with the exact role file and assignment. [Native specialist agents](docs/engineering/native-agents.md)

## Execution and handoff

- Work within the assigned scope. Planning leaves application source untouched. Independent review is read-only. Any shared-tree writes, including documentation and test authoring, require an assigned write slot. Follow the [write-slot and snapshot rules](docs/engineering/development-workflow.md#shared-write-slot) before editing or reviewing.
- Apply backend authorization, data and payment integrity, and secret-handling rules. Preserve EN/NE leaf-key and placeholder parity, theme tokens, vector icons, the exact AsyncStorage pin, and device demonstration fallbacks.
- Run relevant checks with safe local or sandbox data. Record command, exit code, test count where available, and limitations. The [workflow](docs/engineering/development-workflow.md) defines independent QA, security, and code review gates. Resolve review findings before approval. Open Critical or High risks block release.
- Follow the [Git identity checks](docs/engineering/development-workflow.md#verify-git-identity-at-publication) before every authorized commit and push. Include the results in the publication handoff.
- Escalate unclear scope or ownership, overlapping writes, conflicting requirements, significant architecture, financial policy or schema decisions, and access blockers through the Technical Lead. Obtain explicit Product Owner approval before implementing those significant decisions or performing a permitted [sensitive operation](docs/engineering/security-standards.md#sensitive-operation-authorization). Delegation carries only the assigned permissions. Approval remains subject to platform, sandbox, tool, and higher-priority constraints and permanent project rules.
- Use the [handoff template](docs/engineering/handoff-template.md) to report the baseline, inspected diff, evidence, findings, remaining risk, and next role. Record decisions and approvals in the [task record](docs/tasks/README.md). Role activation assigns work to a session. These files do not launch agents.
