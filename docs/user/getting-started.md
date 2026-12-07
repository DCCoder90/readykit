# Getting started

This page walks you through your first sign-in, creating a collection, and finding your way around
readykit on a computer and on a phone.

## Sign in or create an account

Open readykit in your browser at the address the person who runs it gave you.

- **The very first account** on a new server sees **Set up readykit**. Whoever creates it becomes
  the server administrator.
- **Everyone else** chooses **Create an account** on the sign-in page. If you see "Registration is
  closed on this server.", ask the administrator: they can turn on **Allow anyone to create an
  account**, or your server may use single sign-on instead.
- **Single sign-on:** if the server is connected to a sign-in provider, the sign-in page shows a
  **Sign in with …** button. Use that instead of a password.

Passwords need at least 8 characters.

## Create your first collection

A **collection** is one inventory: a household, a vehicle, a cabin, a team's gear. Everything else
(locations, items, kits, checks, the shopping list) lives inside a collection, and you can share a
collection with other people (see [Sharing](sharing.md)).

When you sign in without any collection, readykit asks you to create one:

1. Enter a **Name**, for example "Home".
2. Choose the **Time zone**. Due dates, "today" and the daily reminder all follow it.
3. Choose **Units**: **Metric** or **Imperial (US)**. This is the collection's default, used in
   reminder digests. Each person also picks their own units (see [Your settings](#your-settings)).
4. Choose **Create collection**.

To make another collection later, open **More** in the bottom bar on a phone and choose **New
collection**. On a computer, go to `/collections/new` on your readykit address. If you belong to
several collections, switch between them with the collection menu at the top of the screen.

## Find your way around

readykit adapts to the screen: a sidebar on a computer, a bottom bar on a phone. The pages are the
same.

### On a computer

The **sidebar** on the left lists every page, in four sections:

| Section   | Pages                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------ |
| Inventory | Home, Items, Locations, Scan, Shopping                                                           |
| Plan      | Groups, Kits, Inspections, Kit templates                                                         |
| Organize  | Categories and tags, QR labels, History, Trash                                                   |
| Account   | Collection settings (owners only), Your settings, Appearance, Server administration (admin only) |

Your saved views appear under **Views** (see [Dashboard and views](dashboard-and-views.md#saved-views)),
and pages you pin appear under **Pinned**. **Sign out** is at the bottom of the sidebar.

The **top bar** holds the collection menu, the **Quick find** box (`Ctrl K`), **Scan**, **New item**
and a button that switches between light and dark.

![The dashboard on a computer](../images/desktop-dashboard-light.png)

### On a phone

The **bottom bar** has **Home**, **Locations**, **Items**, **Shopping** and **More**. Everything
else, including your settings and **Sign out**, is under **More**. The top bar has the collection
menu, a **Scan** button and a search button that opens quick find.

![The dashboard on a phone](../images/phone-dashboard.png)

## The dashboard at a glance

**Home** is the dashboard. It answers "what needs my attention?":

- **Summary tiles**: counts of items, overdue and soon-due checks, things expiring soon, things to
  restock, kits needing attention, shopping list rows and recent uses. Tiles link straight to the
  matching filtered list.
- **Needs attention**: overdue checks, checks due in the next days, and kits needing attention.
- Lists for **Expiring soon**, **Rotate soon**, **Needs restock** and **Needs first test**.
- Charts for upcoming expiries, kits by status, usage over time and group readiness.

When nothing needs attention, it says so. You can hide and reorder the parts of the dashboard; see
[Dashboard and views](dashboard-and-views.md).

## A good order to set things up

1. Add your [locations](locations.md): the house, its rooms, the shelves and bins in them.
2. Add [items](items.md) to those locations. If you already have a spreadsheet,
   [import it](import-export.md#import-items-from-a-csv-file).
3. Turn bags and boxes into [kits](kits.md) and set the minimum each item should hold.
4. Add [inspection points](inspections.md) to anything you test, charge or check regularly.
5. Set up [reminders](reminders.md) so you hear about what is due.
6. On your phone, [install readykit](phone-and-offline.md) so it works without a connection.

## Your settings

**Your settings** (in the Account section, or under **More** on a phone) holds things that are yours
alone:

- **Name** and **Units**: **Metric** or **Imperial (US)**. Amounts such as item totals and group
  totals are shown in your units, whatever units they were entered in.
- **Single sign-on**: connect your account to the server's sign-in provider, if there is one.
- **Calendar feed**: see [Reminders](reminders.md#calendar-feed).
- **API tokens**: see [Sharing](sharing.md#api-tokens).

### Appearance

**Appearance** changes how readykit looks for you, on all your devices:

- **Theme**: **Match the device**, **Light** or **Dark**.
- **Accent colour**: a preset or a **Custom colour**. readykit picks a readable text colour for it.
- **Density**: **Comfortable** or **Compact**. Compact applies on wider screens only; phones keep
  large touch targets.
- **Navigation**: pin the pages you use most, hide the ones you never open, and put them in your
  order. Hidden pages are still listed under **More**. **Start page** sets where readykit opens after
  you sign in: the dashboard, most list pages, or one of your saved views.
- **Your views**: rename, reorder or delete your saved views.
