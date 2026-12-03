# Sprint 3 Mobile App — Manual Test Checklist

## Known Issue (Expo Go Compatibility)
- `@react-native-async-storage/async-storage` stays pinned at **`2.2.0`** in `mobile/package.json` for Expo Go compatibility.

## Prerequisites
1. Backend running on `http://0.0.0.0:8000` with `migrate`, `seed_data`, and `seed_marketplace` applied (plus an admin user created via `createsuperuser` for admin verification testing).
2. `mobile/.env` configured with `EXPO_PUBLIC_API_URL` pointing to your backend (`http://localhost:8000`, `http://10.0.2.2:8000`, or `http://<Mac-LAN-IP>:8000`).
3. Start Expo with `cd mobile && npx expo start -c`.

## Manual Test Steps

| Step | Action | Expected Result | Result |
|---|---|---|---|
| 1 | **Open Marketplace tab:** Log in as any user (e.g. customer) and tap the **Marketplace** bottom tab. | Initial skeleton loader appears cleanly, followed by a safe-area header, **Products / Shops** toggle, search bar, city chips, category chips, and seeded products. | |
| 2 | **Switch Products / Shops & apply city filter:** Tap **Damak** chip while on **Products**, then switch toggle to **Shops** and test **All Cities** / **Birtamod** / **Itahari**. | View switches instantly with zero animation; city chips filter products and verified shops cleanly; inactive/unverified shops never appear. | |
| 3 | **Category & search filters:** On **Products**, tap a category chip (e.g. **Puja Samagri**) and type a keyword (e.g. `Sindoor` or `Brass`) in the search bar, then tap the clear icon or **Clear Filters**. | Filtered results update accurately; empty queries render a clean **EmptyState** with **Clear Filters** action; clearing restores full results. | |
| 4 | **Shop Detail browse:** Switch to **Shops**, tap a verified shop (e.g. *Damak Puja Bhandar*), pull down to refresh, and tap one of its products. | **ShopDetail** displays shop name, verified badge, city/address/phone (when set), and available products; tapping a product opens **ProductDetail**. | |
| 5 | **Product Detail & shop link:** On **ProductDetail**, inspect price (and struck-through regular price if discounted), unit, stock badge, and description, then tap the **Sold by** shop card. (Confirm no *Add to Cart* button exists yet.) | Details match backend data, no cart button is shown (Sprint 4 scope), and tapping the shop card navigates to **ShopDetail**. | |
| 6 | **Festival Checklist linked product tap:** Go to **Home** -> open **Dashain** -> scroll to **Puja Checklist**. Tick an item checkbox, then tap its linked marketplace chip underneath (e.g. *Pure Dashain Abir & Sindoor Pack · Rs. 95 · Damak Puja Bhandar*). | Checkbox tick saves cleanly to `AsyncStorage` without navigating; tapping the product chip navigates directly to **ProductDetail** for that item. | |
| 7 | **Customer cannot access Seller Portal:** Open **Profile** while logged in as a `customer` user. | **Seller Portal** (*My Shop* / *My Products*) section is NOT shown to customers. | |
| 8 | **Seller creates unverified shop:** Register or log in as a `seller`, open **Profile** -> **Seller Portal** -> **My Shop**, fill shop name, city chip, phone, address, and submit. | Shop is created (`201`), top banner displays **Pending Admin Verification**, and creating a shop updates cleanly on pull-to-refresh. | |
| 9 | **Unverified seller blocked from adding products:** Navigate back to **Profile** -> **My Products** while the new shop is still unverified. | Notice banner explains admin verification is required and the **Add Product** button is disabled. | |
| 10 | **Admin verifies shop -> Seller adds, edits & deletes product:** Verify the shop in Django Admin or `PATCH /api/marketplace/shops/{id}/verify/`, pull-to-refresh **My Shop** & **My Products**, tap **Add Product** and submit a product, edit its price/availability toggle (save), then tap **Delete** and confirm. | **My Shop** banner updates to **Verified Shop**; **Add Product** becomes enabled; new product appears in **My Products** and public **Marketplace** (unless marked unavailable); edit and delete work cleanly with validation on invalid prices/stock. | |
| 11 | **Language toggle across new screens (EN / नेपाली):** On **Profile**, switch language between **नेपाली** and **English**, then revisit **Marketplace**, **ShopDetail**, **ProductDetail**, **MyShop**, and **MyProducts**. | Tab labels (`बजार`/`Marketplace`), filter chips, localized product/category names, status pills, currency prefix (`रू.`/`Rs.`), and seller labels switch immediately with zero clipping at 320dp. | |
| 12 | **Offline error & Retry:** Stop the Django backend server, pull-to-refresh **Marketplace** (or open a **ProductDetail**), then restart the server and tap **Retry**. | A friendly readable network error message (never raw JSON) appears with a **Retry** button; tapping **Retry** reloads the screen cleanly. | |
