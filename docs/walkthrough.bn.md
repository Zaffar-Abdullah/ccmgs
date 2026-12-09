# Demonstration walkthrough (বাংলা)

একজন নতুন student এর sign up থেকে শুরু করে একজন অপরিচিত মানুষের certificate যাচাই করা পর্যন্ত, CCMGS এর পুরো
একটা ভ্রমণ। প্রতিটা অংশে আছে কী করতে হবে, আর জোরে পড়ার জন্য একটা ছোট বর্ণনা (narration)। English version:
[walkthrough.md](walkthrough.md)। পুরোটা দেখাতে ২০–২৫ মিনিট লাগে।

## শুরুর আগে

1. Demo data একবার load করো ([deployment.md](deployment.md#15-demo-data-optional) দেখো)। যে password দিয়েছো, মনে রাখো।
2. তিনটা আলাদা browser window খোলো, প্রতিটা আলাদা profile বা private window এ, যাতে একসাথে তিনজন login থাকতে পারে:

   | Window | যে account দিয়ে login | Demo তে ভূমিকা |
   |---|---|---|
   | A | তোমার Master Admin account | department এর administrator |
   | B | `nusrat.head@demo.ccmgs.test` | Robotics & Automation Club এর Head |
   | C | `ayesha@demo.ccmgs.test` | student আর club member |

3. ৭ নম্বর অংশের QR check-in এর জন্য একটা phone হাতের কাছে রাখো।

### Demo account

সবগুলোর password হলো demo data load করার সময় তুমি যেটা দিয়েছো।

| Account | মানুষ | ভূমিকা |
|---|---|---|
| `nusrat.head@demo.ccmgs.test` | Nusrat Jahan | Head, Robotics & Automation Club |
| `tanvir.head@demo.ccmgs.test` | Tanvir Hasan | Head, Debate Society |
| `farhana.head@demo.ccmgs.test` | Farhana Akter | Head, Photography Society |
| `rafiul.mod@demo.ccmgs.test` | Rafiul Islam | Moderator, Robotics (শুধু notice আর check-in) |
| `ayesha@demo.ccmgs.test` | Ayesha Siddika | Robotics আর Debate এর member, দুটো certificate |
| `mahin@demo.ccmgs.test` | Mahin Rahman | Robotics আর Photography এর member |
| `sadia@demo.ccmgs.test` | Sadia Islam | Robotics আর Photography এর member |
| `arif@demo.ccmgs.test` | Arif Hossain | Robotics member, bootcamp এর waitlist এ |
| `lamia@demo.ccmgs.test` | Lamia Chowdhury | workshop এ register করেছিল, কিন্তু আসেনি |
| `imran@demo.ccmgs.test` | Imran Kabir | Debate member, Robotics এ application অপেক্ষায় |
| `tasnim@demo.ccmgs.test` | Tasnim Ferdous | Debate member, Photography তে application অপেক্ষায় |
| `rakib@demo.ccmgs.test` | Rakib Ahmed | Debate আর Photography এর member |
| `nabila@demo.ccmgs.test` | Nabila Karim | account approval এর অপেক্ষায় |

সব নাম, email আর ID কাল্পনিক।

---

## ১. পরিচিতি

**করো:** নতুন একটা window এ home page `/` খোলো। Club এর সংখ্যা, পাঁচ ধাপের প্রক্রিয়া আর certificate যাচাইয়ের ঘরটা দেখাও।

<!-- narration:start -->
এটা CCMGS, মানে Campus Club Management and Governance System। আমাদের Database Management Systems কোর্সের
জন্য এটা বানানো। এখন অনেক club চলে ছড়ানো-ছিটানো form, group chat আর spreadsheet দিয়ে। CCMGS সদস্যপদ,
notice, chat, event, উপস্থিতি আর certificate সব এক জায়গায় নিয়ে আসে, আর student, club এর নেতা আর
department, প্রত্যেকের ভূমিকা পরিষ্কার করে দেয়। সবচেয়ে গুরুত্বপূর্ণ নিয়মগুলো, যেমন কে কী করতে পারবে, বা
একটা event এ কয়টা seat, এগুলো PostgreSQL database নিজেই রক্ষা করে।
<!-- narration:end -->

## ২. Sign up আর account approval

**করো:**
1. Private window এ **Sign up** খোলো। `someone@gmail.com` এর মতো একটা ঠিকানা দিয়ে error টা দেখাও।
2. Window A (admin): **Administration → Accounts** খোলো। **Nabila Karim** approval এর অপেক্ষায় আছে, **Approve** চাপো।
3. চাইলে university email দিয়ে নতুন একটা account খুলে দেখাও যে সাথে সাথেই profile form আসে।

<!-- narration:start -->
শুধু university এর email দিয়েই sign up করা যায়। Account তৈরি হওয়ার আগেই database এর একটা hook email এর
domain পরীক্ষা করে, তাই Gmail এর ঠিকানা বাতিল হয়ে যায়। Sign up এর পর student একটা ছোট profile পূরণ করে
অপেক্ষা করে। Master Admin approve না করা পর্যন্ত আর কিছুই খোলে না। এখানে Nabila অপেক্ষায় আছে, আর
administrator তাকে approve করছে। এই সিদ্ধান্ত কে কখন নিয়েছে, সেটা audit log এ লেখা থাকে।
<!-- narration:end -->

## ৩. Club এ যোগ দেওয়া

**করো:**
1. যেকোনো window: **Club directory** খুলে **Robotics & Automation Club** এর page খোলো।
2. Window B (Nusrat, Head): club টা খুলে **Applications** tab এ যাও। Imran Kabir apply করেছে। তার উত্তর পড়ে **Approve** চাপো।
3. **Members** দেখাও: Imran এখন তালিকায় আছে।

<!-- narration:start -->
Club directory সবার জন্য খোলা, তাই যে কেউ দেখতে পারে কোন কোন club আছে আর কারা নতুন সদস্য নিচ্ছে। Student
club এর প্রশ্নের ছোট উত্তর দিয়ে apply করে। Club Head নিজের workspace এ application গুলো দেখে। Nusrat যখন
Imran কে approve করে, database একই transaction এ তার সদস্যপদ তৈরি করে। একই club এ একজন student এর দুটো
অপেক্ষমাণ application থাকতে পারে না, কারণ একটা partial unique index সেটা আটকে দেয়।
<!-- narration:end -->

## ৪. ভূমিকা, notice আর real-time chat

**করো:**
1. Window B: **Moderators** tab খোলো। দেখাও যে Rafiul Islam একজন Moderator, যার মাত্র দুটো permission: notice আর check-in।
2. **Notices** খোলো: উপরে pin করা "Workshop kits are ready" notice টা Rafiul দিয়েছে।
3. Window B আর window C: দুটোতেই **Chat** খুলে Robotics club এর channel খোলো। একটা থেকে message পাঠাও, অন্যটায় reload ছাড়াই চলে আসবে।

<!-- narration:start -->
প্রতিটা club এর একজন Head থাকে, আর কয়েকজন Moderator থাকতে পারে। Head ঠিক করে দেয় একজন Moderator কোন কোন
permission পাবে। Rafiul notice দিতে আর check-in চালাতে পারে, কিন্তু সদস্য approve করতে বা club এর setting
বদলাতে পারে না। কিছু permission শুধু Head এর, সেগুলো কাউকে দেওয়াই যায় না। Club এর chat real time এ চলে।
প্রতিটা chat channel এ কে ঢুকতে পারবে, সেটা বর্তমান সদস্যপদ দেখে একটা security policy ঠিক করে। তাই কেউ club
ছাড়লে সাথে সাথেই সে আর message পায় না।
<!-- narration:end -->

## ৫. Meeting আর task

**করো:** Window B: **Meetings** খুলে শেষ হওয়া "Monthly planning meeting" দেখাও, তার উপস্থিতি আর minutes সহ।
তারপর **Tasks** খুলে বিভিন্ন অবস্থার task দেখাও।

<!-- narration:start -->
Club গুলোর নিজেদের কাজও গুছিয়ে রাখতে হয়। Meeting এ কে উপস্থিত ছিল আর কী সিদ্ধান্ত হলো, সেটা লেখা থাকে।
প্রতিটা task এর একটা priority, শেষ তারিখ, দায়িত্বপ্রাপ্ত মানুষ আর অবস্থা থাকে। প্রতিবার অবস্থা বদলালে
সেটা একটা history table এ জমা হয়, তাই club দেখতে পারে কাজটা কীভাবে শুরু থেকে শেষ পর্যন্ত এগিয়েছে।
<!-- narration:end -->

## ৬. Event, seat সংখ্যা আর waitlist

**করো:**
1. Window C (Ayesha): **Events** খুলে **Arduino Basics Bootcamp** খোলো। এতে ৩টা seat, Ayesha র seat নিশ্চিত।
2. Private window এ `arif@demo.ccmgs.test` দিয়ে login করে একই event খোলো: Arif waitlist এ আছে।
3. Window C: **Cancel my registration** চাপো। Arif এর window reload করো: এখন তার seat নিশ্চিত, আর একটা notification এসেছে।

<!-- narration:start -->
প্রতিটা event এর seat সংখ্যা নির্দিষ্ট। অনেক student একই মুহূর্তে register করলে database seat গোনার সময়
event এর row টা lock করে রাখে, তাই কখনো seat এর বেশি মানুষ ঢুকতে পারে না। আমরা দশটা seat এর জন্য একসাথে
ত্রিশজনের registration দিয়ে পরীক্ষা করেছি, আর ঠিক দশজনই নিশ্চিত হয়েছে। Event ভরে গেলে student রা waitlist
এ যায়। Ayesha cancel করার সাথে সাথেই waitlist এর প্রথম জন, Arif, নিজে থেকেই seat পেয়ে যায়, আর তাকে জানানো হয়।
<!-- narration:end -->

## ৭. QR check-in

Bootcamp এখনো কয়েকদিন দূরে, আর check-in খোলে event শুরুর মাত্র এক ঘণ্টা আগে। তাই এখনই একটা ছোট event বানাও।

**করো:**
1. Window B (Nusrat): club এর **Events** এ গিয়ে একটা event বানাও, যেটা **এখন থেকে ১০ মিনিট পরে শুরু** হবে আর
   তার দুই ঘণ্টা পরে শেষ হবে। **Issue certificates to attendees** এ টিক দাও। **Create draft** চাপো, তারপর **Publish**।
2. Window C (Ayesha): event টা খুলে **Register**, তারপর **Show my check-in QR** চাপো।
3. Phone এ Window B, অথবা `rafiul.mod@demo.ccmgs.test` দিয়ে login করে: event খুলে **Open check-in scanner**, তারপর
   **Start camera** চেপে Ayesha র QR scan করো।
4. একই code আবার scan করে দেখাও যে এবার বাতিল হয়।

<!-- narration:start -->
দরজায় প্রত্যেক student নিজের phone থেকে একটা QR code দেখায়। Code এর ভেতরে একটা random token থাকে। Database
শুধু ওই token এর hash রাখে, token টা নিজে কখনো রাখে না, আর প্রতিটা token একবারই কাজ করে। এখানে আমাদের
Moderator Rafiul, Ayesha র code scan করছে, আর Ayesha র check-in হয়ে গেলো। একই code আবার scan করলে বাতিল
হয়। কারো phone এ camera না থাকলে organizer হাতে check-in করতে পারে, তবে কারণ লিখতে হয়।
<!-- narration:end -->

## ৮. Certificate আর সবার জন্য যাচাই

**করো:**
1. নতুন event শুরু হয়ে গেলে, Window B: event খুলে **Mark completed**, তারপর **Issue to all attendees** চাপো।
2. Window C (Ayesha): **Certificates** খোলো। Workshop আর debate round এর certificate তো আছেই, নতুনটাও এসেছে। **Download PDF** চাপো।
3. Certificate এ ছাপা QR link টা একটা private window এ খোলো, যেখানে কেউ login নেই: page বলবে certificate টা valid।
4. চাইলে: Window B তে event এর **Certificates** তালিকায় একটা certificate এর জন্য **revoke** বেছে কারণ লেখো। যাচাইয়ের page reload করলে এখন revoked দেখাবে।

<!-- narration:start -->
Certificate শুধু তারাই পায়, যাদের সত্যিই check-in হয়েছে, আর সেটাও event শেষ হওয়ার পরে। দুবার issue করলেও
কখনো একই certificate দুটো তৈরি হয় না। প্রতিটা certificate এর একটা serial নম্বর আর একটা যাচাই code থাকে। PDF
এ একটা QR code থাকে, যেটা একটা public page খোলে। যে কেউ, যেমন একজন নিয়োগকর্তা, কোনো account ছাড়াই scan করে
দেখতে পারে certificate টা valid, revoked, নাকি নতুন certificate দিয়ে বদলানো।
<!-- narration:end -->

## ৯. Report আর export

**করো:**
1. Window B: club এর **Reports** tab খোলো। Approval rate, retention, fill rate, attendance rate আর certificate issue rate দেখাও। Members CSV download করো।
2. Window A: পুরো platform এর হিসাব দেখতে **Administration → Reports** খোলো।

<!-- narration:start -->
Report গুলো page খোলার মুহূর্তেই আসল data থেকে SQL দিয়ে হিসাব হয়, তাই কখনো পুরোনো হয় না। প্রতিটা club পাঁচটা
মূল সূচক দেখে। যেমন, attendance rate হলো যারা check-in করেছে, আর যাদের seat নিশ্চিত ছিল, তাদের তুলনা। Export
করার আগে database permission পরীক্ষা করে, আর export টা audit log এ লেখা থাকে। Spreadsheet এ formula হিসেবে
চলে যেতে পারে এমন লেখাগুলো আগেই নিষ্ক্রিয় করে দেওয়া হয়।
<!-- narration:end -->

## ১০. Administration আর audit

**করো:** Window A: পরপর দেখাও **Clubs & Heads**, **Venues**, **Settings** (অনুমোদিত email domain),
**System health** (email queue আর scheduled job), আর শেষে **Audit log**, যেখানে আজকের demonstration এর সব কাজ দেখা যাবে।

<!-- narration:start -->
পুরো ব্যবস্থার উপর department এর নজর থাকে। Administrator club তৈরি করে, Head নিয়োগ দেয়, venue সামলায়, আর
ঠিক করে কোন email domain দিয়ে sign up করা যাবে। একই venue কখনো একই সময়ে দুবার book হতে পারে না, কারণ database
এর একটা exclusion constraint একে অপরের উপর পড়া booking বাতিল করে দেয়। System health এ email queue আর
scheduled job দেখা যায়। শেষে, audit log এ আজ আমরা যা যা গুরুত্বপূর্ণ কাজ করেছি, সব তালিকা আকারে আছে। এটা শুধু
যোগ করা যায়, একটা trigger কাউকে এটা বদলাতে বা মুছতে দেয় না।
<!-- narration:end -->

## ১১. Database কীভাবে system কে রক্ষা করে

**করো:** চাইলে GitHub এ [database-design.md](database-design.md) খুলে ER diagram দেখাও।

<!-- narration:start -->
Interface এর নিচে আছে আটত্রিশটা table, ছিয়াত্তরটা foreign key আর একশোর বেশি check constraint। প্রতিটা
table এ Row Level Security চালু, তাই প্রতিটা request শুধু সেই row গুলোই দেখতে পায়, যেগুলো ওই user এর দেখার
অনুমতি আছে। Browser কখনো সরাসরি table এ লেখে না, সে stored function ডাকে, যেগুলো আগে permission পরীক্ষা করে।
Design, ER diagram আর একশো চারটা স্বয়ংক্রিয় database test, সবই repository তে আছে।
<!-- narration:end -->

## ১২. সমাপ্তি

<!-- narration:start -->
সংক্ষেপে, CCMGS student দের তাদের club এর জন্য এক জায়গা দেয়, club এর নেতাদের club চালানোর হাতিয়ার দেয়, আর
department কে পুরো তত্ত্বাবধান দেয়। আর গুরুত্বপূর্ণ নিয়মগুলো রক্ষা করে database নিজেই। System টা live চলছে,
source code GitHub এ আছে, আর প্রতিটা module আমাদের team তৈরি ও review করেছে। ধন্যবাদ।
<!-- narration:end -->

---

## সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| Demo account দিয়ে login হচ্ছে না | Demo data load করার সময় যে password দিয়েছিলে, সেটা মিলিয়ে দেখো। |
| "Check-in is outside the allowed time window" | Check-in খোলে শুরুর এক ঘণ্টা আগে। শিগগিরই শুরু হবে এমন event ব্যবহার করো (৭ নম্বর অংশ)। |
| Complete করতে গেলে "The event has not started yet" | শুরুর সময় পার হওয়া পর্যন্ত অপেক্ষা করো। |
| Camera খুলছে না | Browser এ camera এর অনুমতি দাও; site টা `https` দিয়ে খুলতে হবে। অথবা code হাতে লিখে দাও। |
| Notification এর email আসেনি | Demo ঠিকানায় কখনো email যায় না, এভাবেই বানানো। তবে **Notifications** এ notification দেখা যায়। |
