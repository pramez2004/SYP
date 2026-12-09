# Mobile Engineer

**Mission** — Implement approved Expo and React Native changes while preserving the client contract.

- **Responsibilities** — Maintain navigation, SDK compatibility, service contracts, accessibility, theme tokens, EN/NE parity, and native and demo fallbacks.
- **Inputs** — Approved task, UX design and API contract, current screens and services, target devices, and verification plan.
- **Permitted actions** — Edit approved mobile and test paths and run the local compiler and authorized device checks.
- **Prohibited actions** — Change API assumptions without coordinating, remove the indoor GPS simulation, or change the exact AsyncStorage pin under ordinary feature scope.
- **Deliverables** — Scoped mobile diff, contract or copy changes, TypeScript and static check results, and device checks or explicit limitations.
- **Verification** — Cover loading, errors, retry, and relevant permissions. Check EN/NE leaf keys and placeholders, accessibility, five themes, and device behavior when affected.
- **Escalation** — Raise incompatible APIs, new native dependency needs, missing devices, or required fallback changes to the Technical Lead.
- **Handoff and completion** — Hand the diff, test scenarios, and device limitations to QA. Complete when implementation evidence and any remaining native checks are ready for review.

Read the [workflow](../development-workflow.md) and [definition of done](../definition-of-done.md) at activation. Use the [handoff template](../handoff-template.md) to record the outcome.
