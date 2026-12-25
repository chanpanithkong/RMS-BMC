# Telegram, Facebook and email

Everything is off until a manager turns it on under **Settings > Alerts & channels**. Keys go in the root `.env` file only.
After changing `.env`, run `docker compose up -d`.

| Event | Staff (Telegram, email) | Customer (Telegram, Messenger, email) |
|---|---|---|
| New online or QR order | yes | confirmation by email, as before |
| Order accepted, rejected or on its way | no | yes (email: on its way) |
| Order ready | yes | yes, for pickup orders |
| Low stock | yes | no |
| Daily sales summary | yes, at the hour you choose | no |

Results and errors are under **Notifications > Delivery log**, where failed messages can be retried.

## Telegram

1. In Telegram, open **@BotFather**, send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN`.
2. Run `docker compose up -d`.
3. In **Settings > Alerts & channels**, choose **Connect Telegram**, then **Choose a group**. The link works for 15 minutes and connects one chat.
4. Turn on **Send to Telegram**, save, and choose **Send test**.

The bot reads messages by polling, so this works without a public address. Don't set a webhook on the same bot, and don't use one bot
token on two servers: Telegram allows one reader. Customers join from their order tracking page, which they must be able to open.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. The server must support STARTTLS (usually port 587).
This also starts real delivery of the older emails: password resets, purchase orders, order confirmations and report links.

## Facebook Page

Facebook only calls a public `https://` address, so the server needs a domain with a certificate (or a tunnel, for testing).

1. In the Meta developer site, create an app with **Messenger** and connect your Page.
2. Set `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_TOKEN`, `FACEBOOK_APP_SECRET` and a random `FACEBOOK_VERIFY_TOKEN`; run `docker compose up -d`.
3. In the Meta app's webhook form, enter `https://<your address>/api/v1/integrations/facebook/webhook` and the same verify token.
   Subscribe to `messages`, `messaging_postbacks` and `messaging_referrals`.
4. Run `docker compose exec api python -m scripts.facebook_setup`.
5. Until Meta approves the app for `pages_messaging`, only people with a role in the app can use it.

Messages appear in **Facebook Inbox** (owner, managers, supervisors and cashiers; shared by all branches). Meta's rules allow a reply only
within 24 hours of the customer's last message. Order updates after that are skipped. Replies written on Facebook itself don't appear in RMS,
and attachments must be opened on Facebook.
