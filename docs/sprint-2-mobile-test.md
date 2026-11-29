# Sprint 2 Mobile App — Manual Test Script

## Known Issue (Expo Go Compatibility)
- `@react-native-async-storage/async-storage` **3.x** is not included in the Expo Go runtime and fails on startup in Expo Go.
- This project pins `@react-native-async-storage/async-storage` to **`2.2.0`** (Expo SDK 58 compatible) in `mobile/package.json`. Always run `npm install` and start Metro with `-c` to clear any cached bundle.

## Prerequisites
1. Backend running on `http://0.0.0.0:8000` with `migrate` and `seed_data` applied (`ALLOWED_HOSTS` in `backend/.env` includes your Mac's LAN IP if testing on a physical phone).
2. `mobile/.env` created from `mobile/.env.example` with `EXPO_PUBLIC_API_URL` set (`http://localhost:8000` for iOS simulator, `http://10.0.2.2:8000` for Android emulator, or `http://<Mac-LAN-IP>:8000` for Expo Go on a phone).

## Manual Test Steps

| Step | Action | Expected Result | Result |
|---|---|---|---|
| 1 | **Install and start:** In `mobile/`, run `npm install`, then `npx expo start -c`. Open the app in Expo Go or a simulator. | Metro bundles cleanly without native module errors, and the **Login** screen renders. | |
| 2 | **Register customer:** Tap *Register*, select **Customer**, fill username, email, password, confirm password (keep role as customer), and submit. | Account is created (`201`), user is logged in automatically, and the **Home** tab is shown with a greeting. | |
| 3 | **Logout:** Go to the **Profile** tab, tap *Logout*, and confirm. | Tokens are cleared/blacklisted and the app returns to the **Login** screen. | |
| 4 | **Login:** On the **Login** screen, enter the newly registered customer credentials and tap *Sign In*. | App logs in (`200`) and navigates to the **Home** tab. | |
| 5 | **Forgot password:** Log out, tap *Forgot Password?*, enter the registered email and tap *Send Reset Token*. Copy the `uid` and `token` printed in the Django backend console, enter them in Step 2 with a new password, and submit. | Success alert appears, tapping Confirm navigates to **Login**, and logging in with the new password succeeds. | |
| 6 | **Home screen:** Observe the **Home** tab, pull down to refresh, and tap an upcoming festival (or today's festival banner if present). | Greeting shows your name, upcoming festivals load with BS/AD dates and status badge (`Ended`/`Today`/`Tomorrow`/`In N days`), pull-to-refresh reloads without error, and tapping opens **FestivalDetail**. | |
| 7 | **Calendar (change month):** Open the **Calendar** tab. Use prev/next arrows to navigate to **October 2026** (or **November 2026**) and also to an empty month (e.g., **January 2026**). | October/November 2026 display matching festivals with BS and AD dates in the active language; empty months display the localized empty state instead of crashing. | |
| 8 | **Festival detail, dates, rituals & persistent checklist ticks:** Open **Dashain** from Home or Calendar. Check BS and AD dates, scroll through ritual steps, and tick 2–3 items in **Essential** / **Optional** checklist sections. Force-kill and reopen the app, then return to **Dashain**. | Dates show both BS (`2083 Ashwin 25 – 2083 Kartik 8` / Nepali script) and AD (`2026-10-11 – 2026-10-25`); ritual steps appear in order `1..5`; checklist progress updates; ticked items remain ticked after killing and reopening the app. | |
| 9 | **Language switch:** Go to **Profile**, switch language between **नेपाली** and **English**, then revisit **Home**, **Calendar**, and **Dashain** detail. Kill and reopen the app. | All UI labels, festival names/descriptions/significance, ritual steps, checklist items, and BS dates (`date_bs.ne` / `date_bs.en`) switch immediately and stay persisted across app restart. | |
| 10 | **Change password:** On **Profile**, expand *Change Password*, enter current password + matching new password, submit, then log out and log in with the new password. | Success alert appears, old password is rejected on login, and new password logs in cleanly. | |
| 11 | **Token expiry / failed refresh returns to Login:** On **Profile**, trigger password change from another client/API or revoke/blacklist refresh tokens (or let token expire/corrupt stored `refresh_token`), then pull-to-refresh on **Home** or **Calendar**. | Parallel `401` responses trigger at most one refresh attempt; when refresh fails, stored tokens are cleared and the UI automatically returns to the **Login** screen. | |
| 12 | **Backend offline error state:** Stop the Django `runserver`, then open or pull-to-refresh **Home** / **Calendar** (or try logging in). Start the server again and tap **Retry**. | A short readable network error message (never raw JSON) appears with a **Retry** button; tapping **Retry** once the server is back loads the data cleanly. | |
