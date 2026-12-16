# CB-INT-003 Mobile application integration

- **Date** December 16, 2026 (Nepal time)
- **Baseline** `main` at `4298c40e173f1d9eb3f6ea6a4c97408c3ecba9af`
- **Owner** Mobile Engineer, coordinated by the Technical Lead
- **Workflow** Lightweight documentation handoff for development integration verification
- **Scope** Active Docker health, Expo connection, simulator preview, synthetic login, persistence, logout, and Home. The Product Owner authorized focused execution against the seeded development stack and existing hardware. Historical qualification is outside this task.

## Write slot

The primary CB-INT-003 session acquired the available slot at 08:55 Nepal time for this task record. The in-scope repository manifest contains this new file. Relevant baseline diffs for mobile, backend, and deploy paths were empty. The pre-existing qualification monitor changes, untracked qualification documents, and capacity probe are outside the manifest.

## Development verification

| Check | Command or scenario | Result |
| --- | --- | --- |
| Active Compose project | `docker --context desktop-linux ps -a --filter label=com.docker.compose.project=chaadbaad-dev19-fresh` | Exit 0. Django and PostgreSQL were healthy, the prior migration service had exited 0, and Django was published at `127.0.0.1:8000`. The prior closure records PostgreSQL 19.0 and 56 migrations. |
| Django health and system check | `curl -fsS http://127.0.0.1:8000/api/health/` and `cbfresh exec -T backend python manage.py check` | Both exit 0. Health HTTP 200 and zero system check issues. |
| External integrations | Selected Docker settings, effective Django email backend, and Compose service listing | Dummy email backend, no reset email worker, empty Groq and Khalti keys, and eSewa pointed at the invalid development host. |
| Expo connection | Process-local `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000` with `EXPO_NO_DOTENV=1` and Metro `--localhost` | Local Expo SDK 58.1.0 started. Metro status and listener verified on `127.0.0.1:8081`. Existing private files were preserved. |
| iOS preview | iPhone 17 Pro, iOS 26.5, Expo Go 58.0.9 | Installed the missing free Expo Go simulator client from Expo's SDK 58 release. A temporary XCTest accepted the initial open prompt and Chaad Baad rendered its login screen. |
| Android preview | Galaxy S24 (SM-S921B), Android 17, installed Expo Go 58.0.7 | The device authorized USB debugging and Expo Go rendered Chaad Baad through temporary ADB reverse forwards for ports 8000 and 8081. Django and Metro stayed on host loopback. |
| Synthetic API session | Register one customer through Django HTTP, then check anonymous profile, login, signed-in profile, refresh, tracked celebrations, logout, and old refresh rejection | Exit 0. HTTP 201 for registration, HTTP 200 for authenticated operations, and HTTP 401 for anonymous profile and revoked refresh. Synthetic account retained in the development environment. |
| Home feeds | GET `/api/festivals/today/` and `/api/festivals/upcoming/` | Exit 0. HTTP 200 on both, with zero today and ten upcoming. |
| TypeScript | `cd mobile && ./node_modules/.bin/tsc --noEmit` | Exit 0. |
| Mobile tests | `node --test --test-reporter=dot mobile/tests/*.test.cjs` | Exit 0, 81 tests. |
| Localization and dependency pin | `node scripts/ci/verify-mobile.cjs locales mobile`, `node scripts/ci/verify-mobile.cjs lock mobile`, and installed package version read | Exit 0. EN/NE structure and placeholders matched for 1,004 leaf keys each. AsyncStorage is pinned, locked, and installed at 2.2.0. |

## Device flows

- **iOS verified.** The synthetic account signed in through the native form. Home rendered the seeded Yomari Punhi card, and Django returned HTTP 200 for the profile, today, upcoming, tracked celebrations, and featured detail requests. Terminating Expo Go and reopening the same local URL restored the authenticated Home without a second sign-in. The app sent logout to Django and received HTTP 200. A second full relaunch showed the login form. The final native XCTest command exited 0 with one test passed. Earlier runs encountered Expo Go's first-run overlay and floating developer control over the profile button. Moving the control cleared the test obstruction.
- **Android partially verified.** The authorized USB connection and Expo Go preview worked. The guarded Android form submission reached Django and received HTTP 401. Android login, Home data, persistence, and logout remain unverified. The USB connection dropped once and the phone switched apps during the initial input attempt. Input paused until the phone was handed back, and the retry checked Expo Go was foreground before each input command. The initial disposable password was then rotated through the local API as a precaution. The old password returned HTTP 401. At handoff the phone remained connected with both USB forwards available.
- **Source and evidence.** Verified the mobile, backend, and deployment Git diff against the stated baseline. Metro bundled the working mobile source with the existing installed dependencies and the process-local API origin. The test command used a temporary Xcode UI target and ran on the existing booted simulator. Results are development self-checks. The task record is the sole repository deliverable.

## Normal development

Use the existing [development setup](../engineering/development-setup.md) to define `cbfresh` from the repository root.

```bash
cbfresh up --no-build --pull never -d --wait
cbfresh ps -a
curl -fsS http://127.0.0.1:8000/api/health/
cbfresh exec -T backend python manage.py check

cd mobile
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 \
  EXPO_PUBLIC_API_URL=http://127.0.0.1:8000 \
  ./node_modules/.bin/expo start --localhost
```

Press `i` with the compatible Expo Go simulator client already installed. For Android over trusted Wi-Fi, use the documented LAN binding and Expo configuration in the setup guide, verify API health in the phone browser, and restore loopback after the session.

For the verified USB route, keep Metro running with the iOS settings above. In a second terminal with the authorized phone connected, run the following commands. The forwards are already set for this USB session.

```bash
adb devices
adb reverse --no-rebind tcp:8000 tcp:8000
adb reverse --no-rebind tcp:8081 tcp:8081
adb shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 -p host.exp.exponent
```

## Definition of done and handoff

| Check | Status and evidence |
| --- | --- |
| Approved requirements and acceptance criteria satisfied | Pass in development self-checks. The Product Owner accepted the iOS result and the Android follow-up verified the outstanding flows. |
| Diff stays in scope and preserves unrelated work | Pass. The tracked baseline and pre-existing working changes were preserved. |
| Architecture, API contracts, and compatibility | Pass. Existing endpoints and documented Expo configuration were used. |
| Relevant regression tests added where needed | Not applicable. No application code changed. |
| Existing relevant automated tests | Pass. 81 mobile tests and manifest/lock validation. |
| Django system check | Pass. Zero issues. |
| Migration history, schema drift, and PostgreSQL behavior | Not applicable. Existing active backend used through HTTP. |
| TypeScript compilation | Pass. |
| EN/NE parity, theme tokens, vector icons, and device fallbacks | Pass for source preservation and static parity. The iOS preview rendered the existing interface in Nepali and English. |
| Independent QA | See the follow-up review disposition in the task thread. |
| Independent security review | Not applicable. No authentication, payment, data, or infrastructure change. |
| Independent code review | See the follow-up review disposition in the task thread. |
| Physical-device verification | Pass. Galaxy S24, Android 17, Expo Go 58.0.7. See the Android follow-up. |
| Documentation and evidence reflect actual behavior | Pass. |
| Dependencies, lockfiles, and unrelated work | Pass. Existing pinned dependencies and files were preserved. |
| Secrets, private data, and local artifacts in diff | Pass. Evidence records only synthetic outcomes and sanitized statuses. |
| Snapshot and evidence verified before Product Owner approval | Unverified. Independent review and Product Owner approval are pending. |

The primary CB-INT-003 session released the write slot at 09:05 Nepal time. Slot status is **Available**. Handoff goes to the Technical Lead for independent review of the evidence record. Physical Android authentication remained open at that handoff. No approval, commit, or push was recorded.

## Android follow-up

The Product Owner accepted the iOS integration results and requested the Android follow-up. Existing mobile checks were carried forward. The same Galaxy S24, Expo Go installation, USB forwards, Metro process, and healthy Docker backend were used.

| Check | Evidence |
| --- | --- |
| Earlier HTTP 401 | The prior request reached Django. One controlled wrong password returned HTTP 401 with `invalid_credentials`. The current private disposable credential returned 200, its profile matched the synthetic customer, and its probe session logged out with HTTP 200. The earlier text-entry run did not establish the exact submitted values. A credential rejection is consistent with the evidence. No authentication code defect was reproduced. |
| Supervised Android sign-in | The Product Owner handed over the foreground Chaad Baad screen. The login form and foreground app were checked before automated text input, and the rendered username matched the fixture before password entry. Tapping the actual Sign In control returned HTTP 200 at 09:10:13 Nepal time. The profile returned HTTP 200. The Samsung Pass save prompt was dismissed. |
| Seeded Home | The app rendered the Yomari Punhi card. Today, upcoming, featured detail, and tracked celebrations returned HTTP 200. |
| Authenticated relaunch | ADB force-stopped Expo Go and verified the previous PID had ended. The project reopened in a new process. Returning it to the foreground restored the synthetic greeting and Yomari Punhi card. Django returned HTTP 200 for profile and Home feeds at 09:11:17, with no new login request in the observation window. |
| Logout | Opened the Android profile drawer, scrolled to Logout, and confirmed. Django returned HTTP 200 at 09:12:21. The native login form reappeared. |
| Signed-out relaunch | Force-stopped Expo Go again and verified a second new process. Reopening the project restored the login form. Zero login or profile requests were observed in the verification window. |
| Application changes | The active mobile, backend, deployment and Compose source matched the pinned baseline. The task record is the sole repository change in scope. |

The follow-up Mobile Engineer session acquired the available write slot at 09:13 Nepal time for this record and released it after the documented results were captured. Slot status is **Available**. The next role is independent QA, using the sanitized UI, HTTP and process evidence and the implementation snapshot recorded in the task thread. Product Owner approval of the final snapshot is pending.

## Closure

**Closed · December 16, 2026.** The Product Owner accepted the reviewed iOS and Android integration results and the R2 task-record snapshot. The accepted pre-closure snapshot is CB-SNAPSHOT-v1 `25bde1a1e915af57fe79bed3f83967435fa3ee19ca6331b2b2f1bb6b271e5f9e` against `4298c40e173f1d9eb3f6ea6a4c97408c3ecba9af`. The reviewed text above is preserved, and all ten bound artifacts matched before this closure was appended.

Both clients reached the seeded Home screen and restored the signed-in session after relaunch against the Docker backend. The Android follow-up also verified logout and a signed-out relaunch. The [development guide](../engineering/development-setup.md#expo-and-lan) records the ongoing setup.
