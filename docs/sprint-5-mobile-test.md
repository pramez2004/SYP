# Sprint 5 Mobile App — Admin Portal Manual Test Checklist

## Prerequisites
1. Backend running on `http://0.0.0.0:8000` with `migrate`, `seed_data`, `seed_marketplace`, and an admin superuser (`createsuperuser`).
2. `mobile/.env` configured with `EXPO_PUBLIC_API_URL` (`http://localhost:8000`, `http://10.0.2.2:8000`, or `http://<Mac-LAN-IP>:8000`).
3. Start Expo with `cd mobile && npx expo start -c` (`@react-native-async-storage/async-storage` pinned at `2.2.0`).

## Manual Test Steps

| Step | Action | Expected Result | Result |
|---|---|---|---|
| 1 | **Customer & seller isolation from Admin Portal:** Log in first as a `customer`, open **Profile**, then log out and log in as a `seller`, and open **Profile**. | **Admin Portal** card is NEVER shown to customers or sellers. | |
| 2 | **Admin login & Portal entry:** Log in with your `admin` superuser account and open **Profile**. | Role badge displays **Admin**; **Admin Portal** card appears with **Platform Overview**, **Shop Approvals**, and **Manage Users** rows (`48dp+` targets). | |
| 3 | **Platform Overview KPIs & reports:** Tap **Platform Overview**, inspect Users / Shops / Festivals / Products cards, Orders & COD Revenue card, Top Shops section, and pull down to refresh. | KPI cards wrap cleanly in 2 columns (safe at 320dp); Delivered Revenue and Estimated Commission (`5%–10%`) match delivered orders (`Rs. 0.00` + empty Top Shops banner if none delivered yet). | |
| 4 | **Shop Approvals moderation flow:** Create a new unverified shop with a seller account, return to Admin -> **Shop Approvals** (or tap the **Shops** KPI card on Overview), filter **Pending**, search by shop name/city, then tap **Approve Shop**. | Newly created pending shop surfaces at top of `All` and inside `Pending`; after approving, badge turns **Verified**, and the shop appears publicly in **Marketplace -> Shops**. | |
| 5 | **Revoke & Active toggle:** On **Shop Approvals**, tap **Deactivate** (confirm dialog) then **Activate** on a shop, and test **Revoke** verification (confirm dialog). | Badges and public Marketplace visibility reflect each change cleanly; errors display inline banners instead of raw JSON. | |
| 6 | **Manage Users deactivate/reactivate & self guard:** Open **Manage Users**. Confirm your own admin row displays the **You** pill with no deactivate button. Tap **Deactivate** on a demo customer/seller (confirm), pull-to-refresh, then tap **Activate**. | Deactivated user updates immediately; self-deactivation is disabled cleanly; deactivated users cannot log in until reactivated. | |
| 7 | **Language toggle across Admin Portal (EN / नेपाली):** Switch language in **Profile** between **नेपाली** and **English**, then revisit **Platform Overview**, **Shop Approvals**, and **Manage Users**. | All headers, KPI labels, order statuses, filter chips, badges, and buttons update immediately without clipping at 320dp. | |
| 8 | **Offline error & Retry:** Stop the Django backend server, pull-to-refresh **Platform Overview** / **Shop Approvals** / **Manage Users**, restart the server, and tap **Retry**. | Friendly network error screen appears (never raw JSON) with **Retry**, reloading data cleanly once the backend returns. | |
