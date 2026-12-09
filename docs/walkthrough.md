# Demonstration walkthrough

A complete tour of CCMGS, from a new student signing up to a certificate being verified by a stranger.
Each part has the steps to perform and a short narration to read aloud. A Bangla version is in
[walkthrough.bn.md](walkthrough.bn.md). The full tour takes about 20–25 minutes.

## Before you start

1. Load the demo data once (see [deployment.md](deployment.md#15-demo-data-optional)). Note the password you set.
2. Open three browser windows, each in its own profile or private window, so three people can be signed in at once:

   | Window | Sign in as | Role in the demo |
   |---|---|---|
   | A | your Master Admin account | department administrator |
   | B | `nusrat.head@demo.ccmgs.test` | Head of the Robotics & Automation Club |
   | C | `ayesha@demo.ccmgs.test` | student and club member |

3. Keep a phone ready for the QR check-in in part 7.

### Demo accounts

All use the password you set when loading the demo data.

| Account | Person | Role |
|---|---|---|
| `nusrat.head@demo.ccmgs.test` | Nusrat Jahan | Head, Robotics & Automation Club |
| `tanvir.head@demo.ccmgs.test` | Tanvir Hasan | Head, Debate Society |
| `farhana.head@demo.ccmgs.test` | Farhana Akter | Head, Photography Society |
| `rafiul.mod@demo.ccmgs.test` | Rafiul Islam | Moderator, Robotics (notices and check-in only) |
| `ayesha@demo.ccmgs.test` | Ayesha Siddika | member of Robotics and Debate, two certificates |
| `mahin@demo.ccmgs.test` | Mahin Rahman | member of Robotics and Photography |
| `sadia@demo.ccmgs.test` | Sadia Islam | member of Robotics and Photography |
| `arif@demo.ccmgs.test` | Arif Hossain | Robotics member, on the bootcamp waitlist |
| `lamia@demo.ccmgs.test` | Lamia Chowdhury | registered for the workshop but did not attend |
| `imran@demo.ccmgs.test` | Imran Kabir | Debate member, application to Robotics pending |
| `tasnim@demo.ccmgs.test` | Tasnim Ferdous | Debate member, application to Photography pending |
| `rakib@demo.ccmgs.test` | Rakib Ahmed | member of Debate and Photography |
| `nabila@demo.ccmgs.test` | Nabila Karim | account waiting for approval |

All names, emails and IDs are fictional.

---

## 1. Introduction

**Do:** open the home page `/` in a fresh window. Point to the live club figures, the five-step flow and the
certificate check box.

<!-- narration:start -->
This is CCMGS, the Campus Club Management and Governance System, built for our Database Management Systems
course. Today, clubs are often run through scattered forms, group chats and spreadsheets. CCMGS brings
memberships, notices, chat, events, attendance and certificates into one place, with clear roles for
students, club leaders and the department. The most important rules, such as who may do what and how many
seats an event has, are enforced inside the PostgreSQL database itself.
<!-- narration:end -->

## 2. Sign-up and account approval

**Do:**
1. In a private window, open **Sign up**. Try an address like `someone@gmail.com` and show the error.
2. Window A (admin): open **Administration → Accounts**. Find **Nabila Karim**, waiting for approval, and press **Approve**.
3. Optionally, sign up a new account with a university address to show that the profile form opens at once.

<!-- narration:start -->
Only university email addresses can register. A database hook checks the domain before the account is
created, so a Gmail address is rejected. After signing up, the student fills in a short profile and then
waits. Nothing else is available until a Master Admin approves the account. Here Nabila is waiting, and the
administrator approves her. That decision is recorded in the audit log with who made it and when.
<!-- narration:end -->

## 3. Joining a club

**Do:**
1. Any window: open **Club directory** and open the **Robotics & Automation Club** page.
2. Window B (Nusrat, Head): open the club, then the **Applications** tab. Imran Kabir has applied. Read his answer and press **Approve**.
3. Show **Members**: Imran now appears in the list.

<!-- narration:start -->
The club directory is public, so anyone can see which clubs exist and which are recruiting. A student
applies with a short answer to the club's questions. The Club Head reviews applications in the club
workspace. When Nusrat approves Imran, the database creates his membership in the same transaction.
A student can never have two pending applications to the same club, because a partial unique index
forbids it.
<!-- narration:end -->

## 4. Roles, notices and real-time chat

**Do:**
1. Window B: open the **Moderators** tab. Show that Rafiul Islam is a Moderator with only two permissions: notices and check-in.
2. Open **Notices**: the pinned notice "Workshop kits are ready" was posted by Rafiul.
3. Window B and window C: open **Chat** and the Robotics club channel in both. Send a message from one window and watch it appear in the other without reloading.

<!-- narration:start -->
Each club has one Head and can have Moderators. The Head chooses exactly which permissions a Moderator gets.
Rafiul can post notices and run check-in, but he cannot approve members or change club settings, and some
Head-only permissions cannot be delegated at all. Club chat is real time. Access to each chat channel is
checked by a security policy based on current membership, so a member who leaves the club stops receiving
messages immediately.
<!-- narration:end -->

## 5. Meetings and tasks

**Do:** Window B: open **Meetings** and the completed "Monthly planning meeting" with its attendance and
minutes. Then open **Tasks** and show tasks in different states.

<!-- narration:start -->
Clubs also need to organise their own work. Meetings record who attended and the minutes that were agreed.
Tasks have a priority, a due date, assignees and a status. Every status change is stored in a history
table, so the club can see how work moved from to-do to done.
<!-- narration:end -->

## 6. Events, capacity and the waitlist

**Do:**
1. Window C (Ayesha): open **Events** and the **Arduino Basics Bootcamp**. It has 3 seats; Ayesha has a confirmed seat.
2. Sign in as `arif@demo.ccmgs.test` in a private window and open the same event: Arif is on the waitlist.
3. Window C: press **Cancel my registration**. Refresh Arif's window: he now has a confirmed seat and a notification.

<!-- narration:start -->
Events have a fixed capacity. When many students register at the same moment, the database locks the event
row while it counts seats, so it can never overbook. We tested this with thirty simultaneous registrations
for ten seats, and exactly ten were confirmed. When the event is full, students join a waitlist. As soon as
Ayesha cancels, the first person on the waitlist, Arif, is promoted automatically and notified.
<!-- narration:end -->

## 7. QR check-in

The bootcamp is days away, and check-in opens only one hour before an event starts, so create a short
event now.

**Do:**
1. Window B (Nusrat): in the club, open **Events** and create an event that **starts 10 minutes from now**
   and ends two hours later, and tick **Issue certificates to attendees**. Press **Create draft**, then **Publish**.
2. Window C (Ayesha): open the event, press **Register**, then **Show my check-in QR**.
3. Window B on a phone, or sign in as `rafiul.mod@demo.ccmgs.test`: open the event, press
   **Open check-in scanner**, then **Start camera**, and scan Ayesha's QR code.
4. Scan the same code again to show that it is rejected.

<!-- narration:start -->
At the door, each student shows a QR code from their phone. The code contains a random token. The database
stores only a hash of that token, never the token itself, and each token works exactly once. Here our
Moderator, Rafiul, scans Ayesha's code and she is checked in. Scanning the same code again is refused.
If a phone has no camera, the organizer can check a student in manually, and must give a reason.
<!-- narration:end -->

## 8. Certificates and public verification

**Do:**
1. After the new event has started, Window B: open it, press **Mark completed**, then **Issue to all attendees**.
2. Window C (Ayesha): open **Certificates**. She has certificates from the workshop and the debate round, plus the new one. Press **Download PDF**.
3. Open the QR link printed on the certificate in a private window, where nobody is signed in: the page says the certificate is valid.
4. Optional: in Window B, on the event's **Certificates** list, choose **revoke** for one certificate and give a reason; reload the verification page and it now says revoked.

<!-- narration:start -->
Certificates are issued only to students who were actually checked in, and only after the event is
completed. Issuing twice never creates duplicates. Every certificate gets a serial number and a
verification code. The PDF carries a QR code that opens a public page. Anyone, for example an employer,
can scan it without an account and see whether the certificate is valid, revoked or replaced.
<!-- narration:end -->

## 9. Reports and exports

**Do:**
1. Window B: open the club **Reports** tab. Show approval rate, retention, fill rate, attendance rate and certificate issue rate. Download the members CSV.
2. Window A: open **Administration → Reports** for the platform-wide figures.

<!-- narration:start -->
Reports are calculated by SQL at the moment the page opens, from live data, so they are never out of date.
Each club sees five key indicators. For example, the attendance rate compares students who checked in with
students who had a confirmed seat. Exports check permissions in the database and are written to the audit
log, and cells that could run as spreadsheet formulas are neutralised.
<!-- narration:end -->

## 10. Administration and audit

**Do:** Window A: show **Clubs & Heads**, **Venues**, **Settings** (allowed email domains), **System health**
(email queue and scheduled jobs) and finally **Audit log**, where every action from this demonstration appears.

<!-- narration:start -->
The department keeps oversight. Administrators create clubs and appoint Heads, manage venues, and decide
which email domains may register. A venue can never be double-booked, because an exclusion constraint in the
database rejects overlapping bookings. System health shows the email queue and the scheduled jobs. Finally,
the audit log lists every important action we performed today. It is append-only: a trigger blocks any
attempt to edit or delete it.
<!-- narration:end -->

## 11. How the database protects the system

**Do:** optionally open [database-design.md](database-design.md) on GitHub and show the ER diagrams.

<!-- narration:start -->
Under the interface there are thirty-eight tables, seventy-six foreign keys and over a hundred check
constraints. Row Level Security is enabled on every table, so each request can only see the rows that user
is allowed to see. The browser never writes to tables directly; it calls stored functions that check
permissions first. The design, the ER diagrams and one hundred and four automated database tests are all
in the repository.
<!-- narration:end -->

## 12. Closing

<!-- narration:start -->
To summarise, CCMGS gives students one place for their clubs, gives club leaders the tools to run them,
and gives the department full oversight, with the important rules enforced by the database itself.
The system is live, the source code is on GitHub, and every module was built and reviewed by our team.
Thank you.
<!-- narration:end -->

---

## If something goes wrong

| Problem | Fix |
|---|---|
| A demo account cannot sign in | Check the password you set when loading the demo data. |
| "Check-in is outside the allowed time window" | Check-in opens one hour before the start time. Use an event that starts soon (part 7). |
| "The event has not started yet" when completing | Wait until the start time has passed. |
| The camera does not open | Allow camera access in the browser; the site must be opened over `https`. Or type the code manually. |
| A notification email did not arrive | Demo addresses never receive email, by design. Notifications still appear under **Notifications**. |
