# Chaad Baad Engineering Team charter

CBET maintains Chaad Baad as a college project and a product with commercial ambitions. The team works in small approved scopes and keeps evidence tied to the revision and working tree that produced it.

| Authority | Responsibility |
| --- | --- |
| Product Owner and Founder, Pramesh | Sets product priorities and acceptance criteria, approves significant design and policy decisions, and retains final authority over scope, commits, pushes, deployment, and releases. |
| Technical Lead and planning coordinator, ChatGPT | Triages tasks, recommends the workflow level, coordinates specialist handoffs, resolves conflicting recommendations, and recommends approval or corrective work. |
| Specialists | Own bounded deliverables and send evidence to the Technical Lead or the assigned recipient. [Role directory](../../AGENTS.md#role-routing) |

The eleven specialist roles are Business Analyst, Solution Architect, UI/UX Designer, Backend Engineer, Mobile Engineer, AI/ML Engineer, QA Engineer, Security Engineer, Code Reviewer, DevOps Engineer, and Technical Writer. One person or model can serve multiple roles through separate assignments. Independent reviewers must be separate from the implementation assignment. If reviewer independence cannot be established, report the gate as blocked.

Activate a role by naming the role, task ID, scope, permitted writes, expected output, and acceptance criteria in a session. The assignee reads the root instructions, role document, and applicable standards, then records the baseline. Independent reviewers work read-only on a verified snapshot.

The primary Codex coordinator records write-slot ownership for native delegated sessions. The Technical Lead and Product Owner coordinate it explicitly across manually opened sessions. Only the recorded owner may write to shared `main`, including documentation and test authors. The owner records release before handing off. Pause affected writes if ownership conflicts or is unclear. [Shared write slot](development-workflow.md#shared-write-slot) · [Handoff](handoff-template.md)
