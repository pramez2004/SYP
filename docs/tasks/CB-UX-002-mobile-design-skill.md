# CB-UX-002 — Chaad Baad mobile design skill

## Assignment and baseline

| Field | Record |
| --- | --- |
| Owner and workflow | Primary Codex Coordinator. Standard workflow with independent UI/UX, QA, security, and code review. |
| Product Owner approval | The December 9, 2026 assignment authorizes the canonical skill, verified project-local copy, reversible archive of the 13 original project-local design skills, and a minimal routing change if required. The task also records deferred accessibility work. |
| Branch and baseline | `main`, `6b96bdb418db3aef414ef0221c31bbe8a949a931`. The initial worktree and index were clean, 0 ahead and 0 behind `origin/main`. |
| Write slot | Technical Writer `/root/writer` acquired the available slot on December 9, 2026 at 18:49:43 Nepal time (UTC+05:45). The task thread records release, any narrow tool authorization, and review handoffs. |
| Scope and risk | The three canonical Markdown files and this record are the proposed Git additions. The ignored local installation and archive are separate. The catalog must remain restorable and the skill must follow existing mobile architecture, bilingual and accessibility conventions, and truthful commerce and booking states. |
| Acceptance | Inspect the exact Markdown package and separate local catalog manifests, verify reversible archive and rollback, and walk through five representative native scenarios. Check discovery and activation in a fresh session if the running session cannot reload the catalog. |
| Historical baseline | CB-UX-001 concluded `OPTIMIZATION_RECOMMENDED` in the December 9 report, preserved as a UTF-8 final-response export with SHA-256 `e8d871b769cbf91fcec9371ddc76623b71bc55920317726133a3d6a540f7fccf`. Current conclusions require CB-UX-002 evidence. |

Application changes, dependency installation, global configuration changes, permanent removal of originals, Git staging, commits, pushes, and Phase 1 are outside the assignment. The precise skill description routes mobile design tasks, so a change to `AGENTS.md` is unnecessary.

## Skill and review evidence

- [Skill entry point](../engineering/skills/chaad-baad-mobile-design/SKILL.md)
- [Native design reference](../engineering/skills/chaad-baad-mobile-design/references/native-design.md)
- [Product journeys reference](../engineering/skills/chaad-baad-mobile-design/references/journeys.md)

The package uses the project's native themes, navigation, components, accessibility primitives, and EN/NE conventions. Content is original project guidance with two references that load as needed. Independent review uses the exact `CB-SNAPSHOT-v1` capture for these four Git paths and separate identities for the installed copy, archived originals, and lock. The task thread records review round, manifests, digests, verification results, dispositions, limitations, and the acceptance gate. [Review snapshot and evidence workflow](../engineering/development-workflow.md#review-snapshots)

## Reference decisions

Reference consultation informs project-authored guidance. The package contains zero third-party files, scripts, code examples, datasets, assets, or copied notices. Upstream terms establish the scope of the cited source only. Installed catalog material retains its original terms and provenance.

| Original reference | Verification and use |
| --- | --- |
| Expo design system | Commit `a8f0b6c737fa915e4697f76ea6d9e427df9b19db` shows a skill diff, including its MIT declaration. The complete file and applicable license side by side at that revision were unverified. Consult the public main-branch text on adopting an existing system. The main plugin license is MIT. [Commit](https://github.com/expo/skills/commit/a8f0b6c737fa915e4697f76ea6d9e427df9b19db) · [Skill](https://github.com/expo/skills/blob/main/plugins/expo/skills/expo-design-system/SKILL.md) · [Plugin license](https://github.com/expo/skills/blob/main/plugins/expo/LICENSE) |
| Callstack React Navigation | Reverified `2766baa46ca0fe7c16cc5ab4d0077ccec2e95fb9`. The pinned skill and license show MIT. Consulted for React Navigation 7 and preserving an existing navigator configuration. [Pinned skill](https://raw.githubusercontent.com/callstackincubator/agent-skills/2766baa46ca0fe7c16cc5ab4d0077ccec2e95fb9/skills/react-navigation/SKILL.md) · [Pinned license](https://github.com/callstackincubator/agent-skills/blob/2766baa46ca0fe7c16cc5ab4d0077ccec2e95fb9/LICENSE) |
| Vercel React Native | Reverified the entry point at `063bee94c3f4df8453406c830b0a7df0f2860278`. It declares MIT. Separate license terms at that revision were unavailable. Consulted for native list and interaction considerations within the existing dependencies. [Pinned skill](https://github.com/vercel-labs/agent-skills/blob/063bee94c3f4df8453406c830b0a7df0f2860278/skills/react-native-skills/SKILL.md) |
| UI UX Pro Max | The upstream repository publishes MIT terms on its main branch. The revision and terms matching the locally installed dataset and resources remain unverified. Considered for review dimensions only. [Repository](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) · [License](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/LICENSE) |
| Emil Kowalski | The original skill repository license was verified at the local lock revision `cdc447ac47ade70daa931b5134a56f9ba0b26e95` as MIT. The author article informed purposeful press feedback, and the historical audit identified synthetic edge-case review as transferable. The article and individual installed files or assets have separate provenance. [Author article](https://emilkowal.ski/ui/7-practical-animation-tips) · [Pinned repo license](https://github.com/emilkowalski/skills/blob/cdc447ac47ade70daa931b5134a56f9ba0b26e95/LICENSE) |
| Platform and standards | React Native stable docs showed version 0.88 at verification. Consulted those docs and current Apple, Android, and React Navigation guidance for native behavior. Used the December 12, 2024 WCAG 2.2 Recommendation for contrast criteria and W3C Devanagari work as supplemental script context. These are bibliographic pointers to original publisher text. [React Native](https://reactnative.dev/docs/accessibility) · [Apple](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Android](https://developer.android.com/guide/topics/ui/accessibility/apps) · [React Navigation](https://reactnavigation.org/docs/handling-safe-area/) · [WCAG 2.2](https://www.w3.org/TR/2024/REC-WCAG22-20241212/) · [Devanagari notes](https://www.w3.org/International/ilreq/devanagari/) |

## Catalog, synchronization, and rollback

The initial `.agents/skills/` catalog held `banner-design`, `brand`, `break-ui`, `design`, `design-system`, `design-taste-frontend`, `emil-design-eng`, `frontend-design`, `landing-page-design`, `learn-taste`, `slides`, `ui-styling`, and `ui-ux-pro-max`.

| Baseline identity | SHA-256 |
| --- | --- |
| Original catalog path, mode, and content manifest. 180 directories including the root and 1,821 regular files. | `aa3162e99c69dceb49936b72d2eb2a00dc1f0f81d70c0edda253003ad8752c29` |
| Exact root `skills-lock.json` bytes. Format v2, 1,540 bytes, five entries for `break-ui`, `design-taste-frontend`, `emil-design-eng`, `landing-page-design`, and `learn-taste`. | `4f8295c7e6d0b786239f9fe4b0ef0159529b704a8a1084c71d2504105eded695` |

The manifest uses compact ASCII JSON Lines with lexically sorted object keys, no spaces around separators, ASCII escaping, and one LF per row. Each row has relative POSIX `path` (root is `.`), four-digit octal `mode`, and `type` (`dir` or `file`). Regular files also have byte `size` and lowercase content `sha256`. Sort rows by path filesystem bytes. Directory sizes and timestamps are outside the manifest. Same-filesystem renames retain original entries and their filesystem metadata.

Work from the repository root with authorized write access and the shared write slot. The canonical package is `docs/engineering/skills/chaad-baad-mobile-design/`. The active skill is `.agents/skills/chaad-baad-mobile-design/`. Keep staging and recovery copies under the archive at `.agents/catalog-archive/CB-UX-002/`. Before each move, confirm the destination is vacant, including no dangling symlink. Use real directories and regular files, check parent paths for symlinks, and check that the source and destination parent are on the same filesystem. Use same-filesystem renames under the shared slot. Confirm the active skill and archive paths are Git-ignored and the archive is outside skill discovery. Stop on unexpected entries, collisions, changed identities, or permission failures. [Codex discovery](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

### First installation on a fresh clone

1. Verify the approved canonical package is present and that `.agents/skills/`, the archive, and root `skills-lock.json` are absent. Keep the lock absent throughout first installation.
2. Create the archive and an empty `.agents/skills/` directory. Copy the canonical package to a vacant `first-install/` path under the archive, preserving file and directory modes. Compare the canonical and staged manifests for exact relative paths, modes, and content hashes.
3. Confirm the active skill path is vacant and the catalog is empty. Rename the verified staged package to the active skill path. Recompute the canonical and installed manifests and confirm they match. If the rename fails, leave the staged package outside discovery. If verification fails after the rename, move that installation to a vacant `failed-first-install/` path under the archive and confirm the catalog is empty.
4. Start a fresh Codex session from the repository root and verify that the skills list shows `chaad-baad-mobile-design` at the project-local active path. If discovery fails, hold the installation as in step 3 and verify the empty catalog before troubleshooting.

### Migrate an existing catalog

Verify the original active catalog against its recorded manifest and the root lock against its recorded digest. Confirm authorized access to move the catalog in both directions. Prepare a replacement catalog outside discovery containing an exact copy of the canonical skill. Verify that copy against the canonical manifest. Save the original manifest as `original-catalog.jsonl` and a byte-identical copy of the root lock as `skills-lock.json` under the archive. Use vacant paths for those records and for `originals/` to protect existing files.

Rename the active catalog to `originals/`. Confirm `.agents/skills/` is now vacant, then rename the replacement catalog into it. If the second rename fails, restore `originals/` to the vacant active path immediately. Keep the root lock byte-identical. Verify the installed package, archived originals, and both lock copies against their recorded identities. Check discovery in a fresh Codex session. If verification or discovery fails after the second rename, move the replacement outside discovery to a vacant archive path, restore `originals/`, and verify the restored catalog and lock. Record the rollback checks.

### Synchronize an existing installation

Verify the current installed copy against its last approved manifest. Copy the canonical package to a vacant staging path under the archive, preserving modes, and compare the staged and canonical manifests. Move only the current active skill to a separate vacant holding path under the archive, then rename the staged package into the vacant active path. Recompute and compare the canonical and installed manifests. Leave other catalog entries and any lock metadata in place. If the second rename fails, restore the previous copy immediately to the vacant active path. If verification fails after that rename, move the replacement to a vacant recovery path outside discovery, then restore and verify the previous copy. Retain the superseded or failed copy outside discovery, update the task evidence, and repeat the applicable review gates when the canonical contents change.

### Roll back a first installation

Confirm the active catalog contains only the installed skill, its manifest matches the recorded installation, and the root lock is absent. Rename the active skill to a vacant `rolled-back-first-install/` path under the archive. Verify the preserved copy against its recorded manifest and confirm the active catalog is empty and the lock is still absent. If the rename fails, retain the active copy and report the failure. If verification fails after the rename, keep the preserved copy outside discovery and investigate before any further move.

### Roll back a migrated catalog

Verify `originals/` and its saved manifest against the original catalog digest. Verify both the archived lock copy and the root lock against the original lock digest. Confirm the active catalog contains only the recorded replacement and its installed manifest matches. Move `.agents/skills/` to a vacant holding path such as `replacement/` under the archive, then restore `originals/` to the vacant active path. If the restore rename fails, move the holding copy back to the vacant active path. Verify the restored manifest, all 13 original entry points, and both lock digests. Retain the replacement and archive metadata outside discovery. Record whether rollback ran on an isolated copy or on the live catalog.

## Verification and acceptance

| Definition of done check | Evidence requirement or applicability |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Unverified until catalog verification and independent checks are recorded. |
| Diff stays in scope and preserves unrelated work | Verify the four captured Markdown paths and separate ignored catalog scope. |
| Architecture, API contracts, and compatibility maintained or changed with approval | Verify source anchors and stack versions. Application architecture and contracts are outside the change. |
| Relevant regression tests added where needed | Not applicable. Skill guidance is evaluated using static checks and five walkthroughs. |
| Existing relevant automated tests pass | Verify document structure, links, whitespace, snapshot, manifests, and catalog rollback. |
| Django system check passes where applicable | Not applicable. No Django changes. |
| Migration drift, history, application, and PostgreSQL behavior verified as applicable | Not applicable. No database changes. |
| TypeScript compilation passes where applicable | Not applicable. No mobile code changes. |
| EN/NE parity, theme tokens, vector icons, and device fallbacks preserved where applicable | Verify the application paths are outside the diff and the skill references the existing conventions. |
| Independent QA recorded `Pass` | Unverified pending QA on the released review capture. |
| Independent security review recorded `Clear` and Critical or High risks resolved | Unverified pending security review on the released review capture. |
| Independent Code Reviewer recorded `Approve` and findings resolved | Unverified pending code review on the released review capture. |
| Physical-device verification recorded where necessary | Not applicable to the Markdown change. Device checks remain deferred for application UI changes. |
| Documentation and evidence reflect actual behavior | Verify source-based walkthroughs and record runtime discovery separately from inferred activation. |
| No unauthorized dependency, lockfile, or unrelated changes | Verify Git scope and the separate root lock identity. |
| No tracked secrets, private data, or local artifacts | Verify changed paths and payloads. Keep the ignored archive and review evidence out of Git. |
| Working-tree snapshot and evidence identities re-verified before final Product Owner approval | Unverified until the final evidence gate. Attach review dispositions and evidence digests from the thread. |

## Proposed accessibility follow-up

CB-UX-001 found that 16 of 60 static normal-text pairs fell below 4.5:1. Fifteen were muted text against three surfaces in each of the five themes. The dark primary button label paired with its fill at 3.82:1. In a separately authorized application task, verify actual screen surfaces, compositing, and text sizes before choosing token changes. Use physical iOS and Android devices to check touch geometry, OS font scaling, Devanagari shaping, VoiceOver and TalkBack, reduced-motion behavior, performance, and demo fallbacks. [Theme tokens](../../mobile/src/constants/theme.ts) · [Shared button](../../mobile/src/components/ui/Button.tsx)

Current static inspection also identified candidates for that follow-up. The seven-column calendar at 320 logical units cannot allocate 48 units of width to each day, and color-coded event indicators are omitted from the accessible date label. Planner quantity buttons use a 40×40 style, and the readiness bar lacks explicit progress semantics. Booking type and service mode choices style selection without explicitly exposing selected state. Verify real hit regions, alternate date access, and announcements before changing the screens. [Calendar](../../mobile/src/screens/CalendarScreen.tsx) · [Planner](../../mobile/src/screens/CelebrationPlannerScreen.tsx) · [Booking form](../../mobile/src/screens/PanditDetailScreen.tsx)
