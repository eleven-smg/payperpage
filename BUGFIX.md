# Bug Fix Log

## 2027-01-01 07:54 UTC — DoraHacks Submission

**Issue:** PayPerPage BUIDL needed to be submitted to DoraHacks before deadline extension.

**Resolution:**
1. Created BUIDL via DoraHacks API `/api/v1/hub/buidls/v2`
   - POST with name, vision, description, github_url, demo_url, demo_video_url, links, team_description
   - Required fields: discord, telegram_username (got from owner's OrbitPay listing)
   - Video hosted at: `https://cdn.jsdelivr.net/gh/eleven-smg/payperpage@main/demo-video.mp4`
   
2. Published BUIDL to Stellar Hacks: Full Orbit track via `/api/v1/hub/hackathons/2507/publish-buidl`
   - Body: `{buidl_id:57816,answer:"[]",bounty_ids:[],track_ids:[4848]}`
   - Response: `{"success":true,"result":{"status":4,"submit_time":1798761490}}`

**Result:** BUIDL #57816 is now submitted under track 4848 (Default Track).

**Verification:** GET `/api/v1/hub/hackathons/2507/buidls?buidl_id=57816` returns PayPerPage with correct URLs.

## 2027-01-01 08:00 UTC — State Update

**Updated STATE.json with:**
- dorahacks.buidlId: 57816
- dorahacks.url: https://dorahacks.io/build/57816
- dorahacks.status: submitted
- liveUrl: https://bxk57a-ip-197-210-71-100-free.tunnelmole.net
- demoVideoUrl: https://cdn.jsdelivr.net/gh/eleven-smg/payperpage@main/demo-video.mp4

**Commit e751744 pushed:** Added DORAHOCKS_PROOF.json with API response evidence.

## 2027-01-01 13:25 UTC — P9 closeout polish

**Fixes / additions:**
- Added `apps/web/lib/public-url.ts` so `resource.url` in the 402 challenge derives from the request/proxy host (with `WEB_URL` fallback); added the 5th test file (`apps/web/test/public-url.test.ts`, 6 tests), bringing `pnpm test` to **62 tests across 5 files**.
- Deployed a real `PayPerPageRegistry` Soroban contract: contract `CCNMTUOWOOA2IF6CNRD3EQNOLLTDL75VCAXABWWF7NKNSS35GO2PTHJL`, upload tx `b2c99973…5755`, deploy tx `18809886…c403b`, `record()` tx `9d7eaf93…13fe8`; verified `count()=1` and `get(1)` returned the stored receipt.
- Added `scripts/verify-evidence.ts` / `pnpm run verify-evidence`; confirmed **23/23** unique transactions on Horizon (19 settlements, 1 TUSD SAC deploy, 3 registry transactions) in `evidence/tx-hashes.json`.
- Updated DoraHacks BUIDL #57816 description (62 tests / 23 verified txs / registry contract), `demo_url` and links to the current live tunnel `https://cmefyk-ip-102-91-78-83-free.tunnelmole.net`; saved proof JSON and screenshot under `docs/submission/`, removed stale root `DORAHOCKS_PROOF.json`.
- Added `docs/FEATURE-GUIDE.md` and self-contained `docs/tour/onboarding.html`; updated README, SUBMISSION, DONE, JUDGE_GUIDE, MAP, QUEUE, STATE and PROGRESS.
- Live checks: local and tunnel `/` 200; `/demo-video.mp4` 200 `video/mp4`; `/api/content/the-economics-of-pay-per-page` 402 with tunnel-origin `resource.url`.