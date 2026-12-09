# Definition of done

Copy this checklist into the task record and attach evidence for the verified [review snapshot](development-workflow.md#review-snapshots). Use **Pass**, **Fail**, **Not applicable**, or **Unverified** for each row. Give a reason for every non-pass. A required check that fails or remains unverified blocks approval. Record the reviewer's disposition when resolving a finding.

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | |
| Diff stays in scope and preserves unrelated work | |
| Architecture, API contracts, and compatibility maintained or changed with approval | |
| Relevant regression tests added where needed | |
| Existing relevant automated tests pass | |
| Django system check passes where applicable | |
| Migration drift, history, application, and PostgreSQL behavior verified as applicable | |
| TypeScript compilation passes where applicable | |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | |
| Independent QA recorded `Pass` on the verified capture with identified evidence where required | |
| Independent security review recorded `Clear` on the verified capture with identified evidence where required and no open Critical or High release risks | |
| Independent Code Reviewer recorded `Approve` on the verified capture with identified evidence and findings are resolved | |
| Physical-device verification recorded where necessary | |
| Documentation and evidence reflect actual behavior | |
| No unauthorized dependency, lockfile, or unrelated changes | |
| No tracked secrets, private data, or local artifacts in the diff | |
| Working-tree snapshot and required evidence identities re-verified before final Product Owner approval, with approval binding both | |

Record commit, push, and release authorizations separately. Verify the complete staged change and bound evidence before commit, and the resulting commit and bound evidence before push. [Workflow](development-workflow.md) · [Testing standards](testing-standards.md)
