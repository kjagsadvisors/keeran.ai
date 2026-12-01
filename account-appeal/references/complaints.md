# Complaints: state attorney general and FTC

A complaint doesn't fix an account by itself. What it does: it puts a dated, documented record with a regulator,
which can get the company to respond through a mediator, and it counts in the pattern regulators watch. It's strongest
when the user paid the company and didn't get what was sold.

## State attorney general (consumer protection division)

### Find the right route

1. Search "<state> attorney general consumer protection complaint" and open the official state page (`.gov`).
2. Read the current instructions on the page itself. Online portals go offline; when they do, offices take email,
   mail or fax, and the email address can change while the portal is down. Use the address the page lists today.
3. Note the division's consumer hotline number from the same site.
4. Download the state's paper complaint form (usually "General Complaint" PDF) if filing by email.

Most consumer divisions mediate: someone reviews the complaint, assigns it to a mediator in the order received, and
then sends a copy to the business (unless the user marks it informational only). That takes weeks, not days. Don't
attribute a platform change the next day to the AG unless the office confirms it acted.

### What to send

One PDF:
1. The state's form, filled in, signed and dated by the user.
2. A statement (`templates/statement.md`): summary; what they pay for and what the plan promises (quote the plan
   page); what happened, dated; what support said, quoted; what the platform's own help pages promise compared with
   what they got; effect on them; what they're asking for (a review by someone with authority, the specific reason,
   a working appeal, refunds for the period).
3. Numbered exhibits (A, B, C…): each screenshot with a caption and its date.

Build it with `scripts/build_complaint.py`. The user signs; Claude never signs or types a signature.

Email: short cover note (portal down / filing by email; what's attached; please confirm receipt and send the case
number), the PDF attached, sent by the user or on their explicit go. Log the date, time and address.

### Supplements

When something changes after filing (lifted, came back, refunded, new removals, a subscription revoked), write a dated
supplement from `templates/supplement.md`, with new exhibits continuing the letters. Include corrections plainly
("my form says X; the payment record shows Y"). The user signs it; append it to the original with
`scripts/build_complaint.py append`. Never edit the signed original.

### Follow-up

If only an auto-reply arrived after about a week: re-read the filing page (the address may have changed), resend the
combined PDF to the current address with the old one on CC, and have the user call the hotline to ask whether it was
logged and for the case number.

## FTC (federal)

reportfraud.ftc.gov → Report Now → "Something else" when nothing fits. The FTC doesn't resolve individual cases but
shares reports with state AGs and law enforcement, so it backs up the state complaint.

Fields you'll meet: a 3,500-character description; did you pay (amount total, method, most recent date); how it
started (Social Media → which app); company name, address, website; the person they dealt with (support agent first
name); then the user's own contact details; then Submit.

Fill it in the user's Chrome with `form_input` or click-and-type (date and select fields sometimes need real typing).
Stop at Submit. Show every value. Submit only on their go. The confirmation page shows the report number once; save
it to the case log immediately. The FTC page suggests a card chargeback; don't recommend one for charges already
refunded or for months the service was delivered.

## Other routes, when they fit

- **BBB complaint** against the company: sometimes answered by someone above front-line support.
- **FCC**: phone, cable, broadband and broadcast only, not social media accounts.
- **Small claims**: check the platform's terms first (arbitration clauses and small-claims carve-outs vary).
- **Press**: a documented story (paid, flagged for something that isn't there, no appeal) can interest reporters who
  cover creators; coverage also helps verification requests. User's call.
