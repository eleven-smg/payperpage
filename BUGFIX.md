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