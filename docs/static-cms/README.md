# Zalina Mini CMS — static site content

A lightweight native editor for marketing text and hardcoded photos. Laravel-powered experiences, galleries, ticket pricing, availability, payments and booking data remain separate and untouched.

## Editor
- AR: /ar/admin/content
- EN: /en/admin/content
- Static copy: Home, About, Experiences, Zones, Gallery, Navigation, Footer and general UI translation namespaces; keys containing ICU variables are not editable.
- Static images: 17 named image slots. Images sourced from the Laravel API are never replaced.
- Select page, language, Text or Images, edit one item, Publish, or Restore original.
- Real JPG, PNG and WebP photos up to 10 MiB, optimized using Sharp to WebP; Arabic and English alt text.
- Public data is overridden on the next request. The original repository files are never changed by CMS edits.
- In Vercel Preview the editor shows a read-only/local image preview without saving. Native publishing works only after the VPS variables below are configured.

## Persistent data
- Environment variable ZALINA_STATIC_CMS_DIR must point to an absolute writable path outside the code, e.g. /var/lib/zalina-cms.
- Storage: published.json, previous version published.previous.json, and media/*.webp files.
- CMS files do not live inside the git checkout and survive ordinary deployments.
- Use one frontend instance/worker with local disk. For multi-instance deployment, introduce shared persistent object storage and cross-process transactional locking.

## VPS activation
1. Locate the actual frontend service on VPS; do not assume its name:
   systemctl list-units '*zalina*' --all
2. Create a persistent folder with owner of the Next.js service:
   sudo install -d -m 700 -o zalina -g zalina /var/lib/zalina-cms
3. Generate a random admin password and hash without putting password plaintext in command history:
   read -rsp 'New CMS password: ' CMS_PASS; echo
   CMS_HASH="$(printf %s "$CMS_PASS" | node -e 'const c=require("node:crypto"); let p="";process.stdin.on("data",x=>p+=x);process.stdin.on("end",()=>{const s=c.randomBytes(16).toString("hex");console.log("scrypt:"+s+":"+c.scryptSync(p,s,64).toString("hex"));})')"
   unset CMS_PASS
   CMS_SECRET="$(openssl rand -hex 32)"
4. Create a private systemd environment file such as /etc/zalina/cms.env, root owned with mode 600. Include:
   ZALINA_STATIC_CMS_DIR=/var/lib/zalina-cms
   ZALINA_CMS_PASSWORD_HASH= [replace with actual CMS_HASH value]
   ZALINA_CMS_SESSION_SECRET= [replace with actual CMS_SECRET value]
   ZALINA_CMS_ORIGIN=https://zalinaarabianvillage.com
5. Set an EnvironmentFile override on the *actual* Zalina frontend systemd service, then daemon-reload and restart. The running service user requires read/write permissions on /var/lib/zalina-cms. Do not put secrets in GitHub or Vercel Preview.
6. Open /ar/admin/content, sign in using admin password, choose an image/text item, publish and verify its public page.
7. Back up the whole directory regularly; include media files and last-version JSON. A new deployment must not remove this path.

## Security
- Password stored as scrypt salt+hash, never in git or client.
- Signed HMAC SHA-256 session with HttpOnly, Secure production, SameSite Strict, 8-hour expiration.
- Login throttled after repeated failures, admin API requires cookie and same-site Origin on modifications.
- Only explicit static text keys and slots are editable. Static copy cannot contain tags or ICU braces.
- Images limited to 10 MiB and JPEG/PNG/WebP, with decoded pixel limits, EXIF/GPS stripped, generated versioned filenames.
- Image reads are public; modifications require admin authentication.
- CMS is disabled when filesystem path or secrets are missing. No publicly writable upload API.
- Test login failure, CSRF/Origin, image validation, backup and restore, persistence after deployment, AR/EN copy isolation, and unchanged booking API.

## Scope
CMS image slots currently include Home hero/day/night; all ten About placements; Experiences hero; Zones hero; Gallery hero/CTA. More literal image locations can be added to the registry as needed. Content retrieved from Laravel should remain owned by Laravel and never be mixed with this static CMS.

### Booking Management

The authenticated Booking Management section saves `booking-settings.json` in `ZALINA_STATIC_CMS_DIR`, separately from public content. Back up this file with the persistent CMS directory and restore it while the frontend is stopped. Its audit retains the latest 30 changes, attributed to the shared CMS administrator; use external backups for longer retention. Missing, invalid or unreadable settings close new bookings. Restore the settings file from a trusted backup, or initialize a missing file by explicitly saving Closed in the authenticated CMS; then separately enable the desired mode. GET never initializes storage. Reset to environment defaults is an explicit action only. Settings take effect on subsequent requests without a restart; existing booking lookup and payment recovery remain available.

The environment is a ceiling: `WEBSITE_BOOKINGS_ENABLED=false`, missing or invalid closes all types, and each `WEBSITE_BOOKING_*_ENABLED=false` or invalid value closes that type. CMS controls can further restrict those permissions. For temporary mock testing, an authorized operator must build and run with `NEXT_PUBLIC_PAYMENT_GATEWAY=mock`, set `WEBSITE_BOOKINGS_ENABLED=mock` and the desired five individual flags to `true`, and restart. To reverse it set `WEBSITE_BOOKINGS_ENABLED=false` and restart; restore previous settings as appropriate. Gateway changes require a frontend rebuild. Live CMS mode requires environment master `true` and a non-mock gateway. Backend publication, availability and pricing remain authoritative.


Website-created bookings require `booking-provenance.json` in the same persistent CMS directory. The server stores only a SHA-256 reference digest, creation gateway and upstream hold/payment expiry. Records are pruned only after an upstream-provided deadline, with a 10,000-record cap; active records are never evicted. When either deadline is null or absent, the record has no inferred expiry and remains until an operator has backend-authoritative evidence that it is safe to remove. Capacity exhaustion closes new creation. Booking creation uses an exclusive Linux `flock` on `booking-provenance.json.flock`, held across the upstream request and provenance write. The runtime requires `flock` from util-linux. A process exit closes the lock helper's stdin and releases the kernel lock; never unlink the lock file while a service may hold it. The lock acquisition timeout is five seconds. A crash or ambiguous upstream result may still require support reconciliation; do not retry blindly. Confirmed zero-total bookings requiring no payment need no provenance record. Back up and restore this file alongside booking settings, preserving restrictive permissions. Missing, expired, corrupt or unavailable provenance blocks payment initiation; legacy bookings remain searchable but require support and backend-authoritative gateway evidence for payment recovery. If recording fails after upstream creation, or the upstream creation request disconnects or its response body cannot be read, the outcome may be ambiguous: contact support to reconcile the upstream booking before attempting another creation. Do not retry blindly. Never recreate provenance by guessing a gateway.

The five controls in Booking Management show the actual effective state independently of unsaved selections. Choose Coming Soon or Open for each service (or Open all / Close all), then Save. In mock operation keep the server gateway set to mock. Closing a product refuses new website creation before forwarding; an explicit closed-product refusal is safe to retry after reopening. An uncertain dispatched creation requires support reconciliation, not another submission. Day Use, Cabin Stay and Wedding creation use persistent browser storage and Web Locks; unsupported or unavailable browser storage/locking prevents safe creation. Mock payment is not an isolated backend: bookings can affect actual inventory.
