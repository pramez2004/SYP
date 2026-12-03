# Sprint 4 Mobile App — Manual Test Checklist

## Prerequisites
1. Backend running on `http://0.0.0.0:8000` with `migrate`, `seed_data`, and `seed_marketplace` applied.
2. `mobile/.env` configured with `EXPO_PUBLIC_API_URL` (`http://localhost:8000`, `http://10.0.2.2:8000`, or `http://<Mac-LAN-IP>:8000`).
3. Start Expo with `cd mobile && npx expo start -c` (keeping `@react-native-async-storage/async-storage` pinned at `2.2.0`).

## Manual Test Steps

| Step | Action | Expected Result | Result |
|---|---|---|---|
| 1 | **Add to Cart from ProductDetail:** Log in as a customer, open **Marketplace** -> tap an in-stock product (e.g. *Pure Dashain Abir & Sindoor Pack*), set quantity to `2` via `-`/`+` stepper, and tap **Add to Cart**. | Confirmation banner appears with **View Cart** action; tapping Marketplace header Cart icon or **View Cart** opens **Cart** showing badge/item count updated cleanly. | |
| 2 | **Quick-Add from FestivalDetail Checklist:** Open **Home** -> **Dashain** -> scroll to **Puja Checklist**, tick a checkbox, then tap **Add** next to a linked marketplace item underneath. | Checklist tick remains persisted locally; inline confirmation banner confirms product added (`quantity: 1`) with **View Cart** shortcut. | |
| 3 | **Cart Quantity Stepper, Remove & Clear Cart:** On **Cart**, tap `+` and `-` on an item, tap the trash icon to remove one item, then test **Clear Cart** (confirming dialog). | Quantities & subtotals (`Rs.`) update cleanly (`PATCH /api/orders/cart/{id}/`); deleting an item removes it; clearing shows clean empty state with **Browse Marketplace** action. | |
| 4 | **Cross-City Checkout Guardrail:** Add a **Damak** product and a **Birtamod** product (or select **Itahari** chip while a Damak product is in cart), fill address/phone, and tap **Place COD Order**. | Friendly validation error explains the shop city mismatch without crashing, no raw JSON appears, cart stays intact, and no stock is deducted. | |
| 5 | **Successful COD Checkout:** Ensure cart contains item(s) matching selected **Delivery City** (e.g. **Damak**), verify *Payment Method: Cash on Delivery (COD)* badge, enter address & phone, and tap **Place COD Order**. | Success alert appears (`201`), cart clears cleanly, app navigates to **Orders** tab, and newly created order displays with status **Placed**. | |
| 6 | **Customer Order Tracking & Cancel on `placed`:** On **Orders** tab (as customer), check the 5-step progress tracker, tap **Cancel Order** on a `Placed` order, and confirm. Create or view a `Confirmed` order and confirm **Cancel Order** is hidden. | Cancelled order updates immediately (`status: Cancelled`) and product stock is restored on backend; non-`placed` orders do not expose **Cancel Order**. | |
| 7 | **Seller Incoming Orders Tab & Seller Portal:** Log out and log in as demo seller (`seller_damak` / `SellerPass123!`). Open **Orders** tab directly, AND also test **Profile -> Seller Portal -> Incoming Orders**. | Seller sees incoming customer orders directly on **Orders** tab (with customer name, delivery address/phone, items, total) and via Profile Seller Portal. | |
| 8 | **Seller Full State-Machine Progression to `delivered`:** On an incoming `Placed` order, tap **Confirm Order** -> **Mark Packed** -> **Out for Delivery** -> **Mark Delivered (COD Paid)**. | Only valid next-step button(s) appear at each step; once `Delivered`, payment chip updates to `COD · Paid` and no further transition buttons appear. | |
| 9 | **Language Toggle (EN / नेपाली) & 320dp Layout Check:** Switch language in **Profile** between **नेपाली** and **English**, then revisit **Cart**, **Orders**, **ProductDetail**, and **SellerOrders**. | All 5 bottom tab labels stay crisp without clipping, status pills/progress steps wrap cleanly at 320dp, and all labels update immediately. | |
| 10 | **Offline Error & Retry:** Stop the Django backend server, pull-to-refresh **Cart** or **Orders**, restart the server, and tap **Retry**. | Friendly network error banner/screen appears (never raw JSON) with **Retry**, reloading cleanly once backend is reachable. | |
