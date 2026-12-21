# CB-FE-004 Admin role reporting

The Product Owner authorized the Technical Lead to resolve the remaining Admin Platform Overview finding from CB-INT-004. Standard bug fix with independent QA, security and code review. Baseline is main at `d3330f79dba67f9c4ed88fa46a53cdf6642602de`. The Technical Lead acquired the shared write slot for the orders summary, mobile response type, dashboard, translations, regression tests and this record. The two modified qualification scripts and eight existing untracked files are outside the change.

## Accounting and compatibility

The previous user aggregate and mobile breakdown enumerated three roles. Each user row now contributes once to total and once to its stored role bucket for customer, seller, delivery, pandit or admin. Deactivated users count in their bucket. Active counts all active users across roles. Adding riders and pandits to the existing filtered counts requires no extra query, profile join or migration. The separate Pandit profile and verification metrics still describe service capacity. Personal purchases have no effect on role counts.

The five counters sum to total for valid roles. User.role has Django choices without a database check constraint. A raw legacy value would contribute to total and, if active, active, leaving a difference equal to the number of unrecognized rows. This finding describes schema behavior. The task did not audit live accounts.

## Provisioning

| Role | Existing path and professional eligibility |
| --- | --- |
| Customer | Mobile Register and the registration API support customer, the default. |
| Seller | Register also supports seller. The seller can create a pending shop. Publishing products requires an active, verified shop. Admin moderation controls verification. |
| Delivery Rider | An authorized operator can create or edit a delivery-role user through Django admin, or an application administrator can assign delivery to an existing account through the user-detail API. The rider profile endpoint creates the one-to-one fleet profile on demand. Active account, delivery role and available profile determine fleet listing. |
| Pandit | Operators can provision the role through the same Django admin or application Admin API paths. Django admin supplies the separate Pandit profile and its verification. The Pandit dashboard reads and updates an existing profile. Booking eligibility requires an active Pandit-role user with a verified, available profile. |
| Administrator | Django createsuperuser sets the application role to admin on save. Authorized operators can assign the admin role through Django admin or the existing Admin user-detail API. Django staff and model permissions govern access to the Django admin site separately. |

Public signup accepts only customer and seller. Users cannot edit their role through their own profile. The Admin API prevents changing one's own role or activation there. Mobile Manage Users exposes activation controls. Professional self-onboarding and a mobile role-assignment interface would require separate product decisions. The isolated demo commands seed_marketplace, seed_riders and seed_pandits provision sample sellers, fleet and Pandit accounts/profiles respectively.

Source anchors include [registration and admin serializers](../../backend/apps/authentication/serializers.py), [user admin](../../backend/apps/authentication/admin.py), [user model](../../backend/apps/authentication/models.py), [rider endpoints](../../backend/apps/orders/views.py), [Pandit profile](../../backend/apps/pandits/views.py), [booking eligibility](../../backend/apps/pandits/booking_lifecycle.py) and [mobile user management](../../mobile/src/screens/AdminUsersScreen.tsx).

## Verification and handoff

The review manifest includes this record. Capture identity, executable check results, review dispositions, write-slot release and evidence digests are recorded separately in the task handoff so that each reviewer inspects the same bytes. The mobile acceptance cases include genuine zero and an unavailable count from an older server, both languages, reading order, loading, failure and session changes. Physical-device inspection of enlarged text and assistive technology is deferred to integrated UI/UX assessment. Product Owner acceptance and publication are separate gates.
