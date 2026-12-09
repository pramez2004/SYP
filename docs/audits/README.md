# Dated audit records

Store audits as `YYYY-MM-DD-short-scope.md`. Include the task ID, date and timezone, scope and exclusions, branch, baseline commit, working-tree state, and files inspected. Preserve historical reports. Add a dated follow-up when new evidence changes the findings.

1. Summarize the baseline and the decision the audit supports.
2. Record static evidence separately from automated, sandbox, and physical-device checks. Include exact commands, exit codes, counts, and limitations where applicable.
3. Document findings by severity with repository-relative evidence, impact, proposed remediation, and any unverified assumptions. Link follow-up tasks and record what remains open.
4. Review the report for secrets, private identifiers, coordinates, local paths, and raw logs with sensitive data. Share any necessary sensitive evidence only through an authorized private channel.

[Security standards](../engineering/security-standards.md) · [Testing standards](../engineering/testing-standards.md) · [Task records](../tasks/README.md)
