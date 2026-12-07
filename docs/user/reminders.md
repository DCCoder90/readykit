# Reminders

readykit can remind you of what is due in two ways: a **calendar feed** that puts due dates and
expiry dates in your calendar app, and a **daily digest** sent to a notification service.

## Calendar feed

The calendar feed is a private link that your calendar app subscribes to. It lists upcoming
inspection due dates and batch expiry dates as all-day events, for example "Inspect: Test alarm —
Smoke alarm" or "Expires: Canned beans (12 can)". Retired and deleted items are left out.

Each person makes their own link, one per collection.

1. Open **Your settings** and find **Calendar feed**.
2. Next to the collection, choose **Create calendar link**.
3. Copy the link and add it to your calendar app as a subscription (often called "Add calendar from
   URL" or "Subscribe"). The link is shown only once.

Anyone with the link can read those dates, so keep it private. If it leaks, choose **Make a new
link**: the old one stops working at once. **Turn off** removes the link. A link also stops working
when you leave the collection.

## Daily digest

Once a day, readykit can send a summary of what needs attention:

- overdue inspections and inspections due soon,
- batches expiring soon,
- rotation suggestions,
- kits that are expired or incomplete,
- items to restock.

The digest goes to one or more **notifiers**. Only collection **owners** can set them up, under
**Collection settings** › **Reminders**.

### Set the time

In **Collection settings**, set the **Daily reminder time**. It is in the collection's time zone.
The digest is sent once a day, after that time, and only on days when there is something to report.

### Add a notifier

1. In **Collection settings**, open **Add notifier**.
2. Choose the **Type**:
   - **ntfy**: push notifications through [ntfy](https://ntfy.sh). The **URL** is the topic URL,
     for example `https://ntfy.sh/my-topic`. Add an **Access token** if your topic needs one.
   - **Apprise (apprise-api)**: forwards to the many services
     [Apprise](https://github.com/caronc/apprise) supports (email, chat apps and more). The **URL**
     is your apprise-api notify URL. A **Tag** is optional.
   - **Webhook (JSON)**: readykit sends a JSON POST to the **URL**, for home automation or your own
     scripts. An optional **Signing secret** lets the receiver check that the message came from
     readykit.
3. Enter a **Name**.
4. Set **Look ahead (days)**: what is due or expiring within this many days is included. It starts
   at the collection's due-soon window.
5. Choose **Add notifier**.

Each notifier has these buttons:

- **Send test**: sends the current digest right away, so you can check that it arrives.
- **Turn off** / **Turn on**: pause or resume it.
- **Delete**: remove it for good.

ntfy and Apprise get a short text version of the digest; the webhook gets structured JSON. The
payload format and signature are described in
[Notifications](../self-hosting/notifications.md).

### Rules that matter

- If a send fails, the notifier shows "Last attempt failed" with the reason. readykit does not retry
  until the next day, so nobody gets the same digest twice.
- Secrets (the signing secret, the ntfy token) are stored so readykit can send, but they are never
  shown again.
- Links in the digest point to the server's public address. If the page warns that this address is
  not set, ask the person who runs readykit.
