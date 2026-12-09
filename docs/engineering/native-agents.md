# Native specialist agents

Chaad Baad's project-scoped Codex profiles live in [`.codex/agents`](../../.codex/agents). Each profile points to its role file, which defines the detailed responsibilities and handoff. The primary Codex session coordinates specialists and the Technical Lead routes decisions and approval gates.

| Agent name | Role | Reasoning effort |
| --- | --- | --- |
| `architect` | [Solution Architect](roles/architect.md) | High |
| `business-analyst` | [Business Analyst](roles/business-analyst.md) | Medium |
| `ui-ux-designer` | [UI/UX Designer](roles/ui-ux-designer.md) | Medium |
| `backend-engineer` | [Backend Engineer](roles/backend-engineer.md) | High |
| `mobile-engineer` | [Mobile Engineer](roles/mobile-engineer.md) | High |
| `ai-ml-engineer` | [AI/ML Engineer](roles/ai-ml-engineer.md) | High |
| `qa-engineer` | [QA Engineer](roles/qa-engineer.md) | High |
| `security-engineer` | [Security Engineer](roles/security-engineer.md) | High |
| `code-reviewer` | [Code Reviewer](roles/code-reviewer.md) | High |
| `devops-engineer` | [DevOps Engineer](roles/devops-engineer.md) | High |
| `technical-writer` | [Technical Writer](roles/technical-writer.md) | Medium |

The profiles omit `model` so they follow Codex's normal model selection and inherit the parent model in the absence of an explicit selection or a configured subagent default. The selected model must support the profile's reasoning effort. [Codex subagent configuration](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents)

## Select and verify an agent

After adding or changing profiles, start a fresh local Codex session from the repository root so it loads the current role definitions. Project configuration is subject to workspace trust and managed policy. Ask Codex to delegate to the exact agent name, for example `architect`. When available, the native spawn tool selects the role through `agent_type`. In a session with generic delegation only, assign the same task to a generic subagent and include the exact role file and permitted actions. Record which form of delegation was used. [Codex configuration layers](https://learn.chatgpt.com/docs/config-file/config-basic)

For a discovery smoke test, select the parent's read-only permission mode and ask for named `architect` and `qa-engineer` subagents. Limit each assignment to inspecting its role and applicable project instructions. Keep the smoke test read-only and limited to one delegation level. Use the configured `agent_type` in the recorded spawn as evidence of named selection. Collect each agent's identity, role, applicable instructions, permitted actions, and handoff format.

## Coordinate assignments

Give each specialist the task ID, baseline or review snapshot, role, scope, permitted actions and paths, and expected handoff. Delegate only relevant work. Parallelize independent read-only analysis where useful and resolve conflicting findings before forwarding the consolidated evidence. Use the [handoff template](handoff-template.md) for results and limitations.

Run at most three specialists at once and delegate only from the primary session. The [project configuration](../../.codex/config.toml) requests three concurrent subagents and a depth of one. The installed Codex release applies `max_depth` only to its V1 collaboration backend. On V2, the one-level rule is carried by the coordinator and specialist instructions. Managed settings can affect the effective concurrency limit. [Versioned Codex configuration schema](https://raw.githubusercontent.com/openai/codex/rust-v0.174.0-alpha.17/codex-rs/core/config.schema.json)

Subagents inherit the parent's effective permissions and approval policy. Role instructions restrict the assigned work. The parent permission mode provides sandbox enforcement. Use read-only mode for review-only sessions when available. Architect, Business Analyst, UI/UX Designer, and independent reviewers default to read-only work. QA may run authorized isolated checks and needs a separate assignment and write slot to author tests.

Keep one authorized writer with explicit paths and a recorded slot. Capture the implementation and release the slot before independent review. Follow the workflow's QA, security, code review, and Product Owner gates as applicable. Obtain separate authorization for commits, pushes, deployments, and other sensitive operations. [Development workflow](development-workflow.md) · [Security authorization](security-standards.md#sensitive-operation-authorization)
