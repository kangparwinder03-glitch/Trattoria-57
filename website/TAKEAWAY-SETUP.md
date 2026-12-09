# Website takeaway orders: how it works and how to switch it on

Customers order on `takeaway.html` (collection only). They pay by card, Apple Pay or Google Pay through Stripe,
or choose cash on collection and type in a code we text them. **Nothing reaches the till until Stripe confirms the
payment, or the text code is right.** Then the order arrives on every tablet like any takeaway: a "Takeaway #" number,
kitchen and bar tickets, the collection time, the automatic takeaway discount, and a red PAID tile for card orders.

## The pieces

| Piece | Where | What it does |
|---|---|---|
| Order page | `website/takeaway.html` (copy it into the T57wedsite repository) | Menu, basket, collection time, payment |
| Order service | `supabase/functions/t57-takeway/index.ts` | Prices the order itself, talks to Stripe and Twilio, puts paid orders on the till |
| Restaurant app (v75) | `docs/index.html` | Publishes the menu for the website, shows website orders, ⭐ Manager → 🌐 Website takeaway orders, guest history |

The website's menu comes from the app: price changes, new dishes and hidden dishes show online as soon as a tablet opens
the app. Dishes marked out of stock show "Sold out". No drinks are sold online.

Customers can order everything the tablets offer for food: extra large, half & half pizzas, pizza and pasta extras,
sauces, dish choices, and today's deals (deal drinks, such as a coffee, are left out online). The order service prices
each of these exactly like the till, including the takeaway discount.

## Protection against fake orders

- Card orders are paid before anything is cooked. Card orders are capped (£100 by default).
- Cash orders need the code texted to a UK mobile, so the number is real.
- Online orders open at 12 noon each day we're open. Collection times only during opening hours, today only, at least 30 minutes ahead, and at most 4 orders per 15-minute time.
- A hidden form field and a minimum filling time catch simple bots. Optional: a Cloudflare Turnstile tick box.
- At most 10 order attempts an hour from one device, 8 a day per phone number, 120 an hour in total.
- All of these (except the limits per device and phone) can be changed in ⭐ Manager → 🌐 Website takeaway orders,
  where you can also switch online orders off on a busy night.

## Switching it on (one time)

1. **Stripe** (stripe.com): make an account. In test mode, copy the **Secret key** (`sk_test_…`).
   In Settings → Payment methods, check Apple Pay and Google Pay are on.
2. **Twilio** (twilio.com) for the cash text codes: make an account, then Verify → Services → Create, and copy the
   **Service SID** (`VA…`), plus the **Account SID** and **Auth token** from the console home page.
3. **Supabase** → your project → Edge Functions → Deploy a new function → via Editor. Name it `t57-takeway` (the live one is spelled like this; the website calls this name), paste
   `supabase/functions/t57-takeway/index.ts`, and **turn off "Verify JWT"**. Deploy.
   (With the Supabase CLI: `supabase functions deploy t57-takeway --no-verify-jwt`.)
4. Supabase → Edge Functions → Secrets: add `STRIPE_SECRET_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID`.
5. **Stripe webhook**: Developers → Webhooks → Add endpoint →
   `https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway`, events `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `checkout.session.expired`. Copy its signing secret (`whsec_…`) into
   Supabase secrets as `STRIPE_WEBHOOK_SECRET`.
6. Open the restaurant app once on any tablet (version 75 or later) so the menu is published.
7. Test with Stripe's test card 4242 4242 4242 4242, any future date, any CVC. When happy, swap the Stripe keys for the
   live ones (`sk_live_…` and the live webhook's secret).

Card or cash only: leave out the Twilio secrets (cash hidden) or the Stripe key (card hidden), or switch either off in the app.

Optional bot check: create a Cloudflare Turnstile widget, add `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` to the secrets.

## Customers

Every website order saves the customer under 👤 Guest profiles by phone number: name, number of takeaways, total spent,
favourite dishes and their last 40 orders (date, number, total, card or cash, what they had).

## Emails (bookings and takeaway)

Sent by Resend (free up to 3,000 a month) from bookings@trattoria57.co.uk. Code: `supabase/functions/t57-takeway/mail.ts`.

- **Website bookings:** the customer gets "We've got your booking", then "Your table is confirmed" when staff tap
  Confirmed, or "Your booking has been cancelled" when staff cancel it. The owner email in the till's Settings gets an
  alert for each new website booking, and customers' replies go to that address too. Bookings made on the till are left alone.
- **Website takeaway:** the customer gets their order and collection time (card orders use the email given to Stripe).
- The database tells the order service each time a day's floor plan with a website booking changes
  (`supabase/web-bookings.sql`, trigger `t57_bk_mail`). Every email is recorded in `t57_docs` (coll `mailed`) so it's never sent twice.

Switching it on: resend.com → Domains → add `trattoria57.co.uk` (Ireland), copy its DNS records into GoDaddy, Verify.
Then API Keys → Create (sending access) and add it in Supabase → Edge Functions → Secrets as `RESEND_API_KEY`.
No key → nothing is sent.

## Delivery (the app)

Switched on, priced and switched off in the till: ⭐ Manager → 📱 App manager → **What the app offers** (Collection orders,
Delivery orders) and **Delivery charges** (charge by miles, minimum order, free delivery amount, earliest delivery, deliveries
per 15 minutes). A feature that is off is hidden in the app. Delivery is paid by card only and has no takeaway discount.

Customers type their address; the order service checks the postcode (postcodes.io, free) and works out the distance.
For exact driving distances add a Google Maps key: Google Cloud → APIs & Services → enable **Routes API** → Credentials →
Create API key (restrict it to the Routes API), then Supabase → Edge Functions → Secrets: `GOOGLE_MAPS_KEY`.
Without a key the distance is the straight line between the postcodes × 1.3.

Delivery orders arrive on the till as 🛵 **Delivery #**, already paid, with the address on the ticket and a "Delivery charge" line on the bill.
