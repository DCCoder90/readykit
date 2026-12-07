# Dashboard and views

This page covers the dashboard, the items table with its filters, saved views, and quick find.

## The dashboard

**Home** is the dashboard. It is made of widgets:

| Widget                | What it shows                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Summary tiles**     | Items, overdue, due soon, expiring soon, to restock, kits needing attention, on the shopping list, and uses in the chosen period. A tile links to the matching filtered list. |
| **Needs attention**   | Overdue checks, checks due in the next days, and kits needing attention.                                                                                                      |
| **Readiness**         | Each group's progress towards its target. See [Groups](groups.md).                                                                                                            |
| **Upcoming expiries** | Batches expiring per week in the coming days, and how many have already expired.                                                                                              |
| **Kits by status**    | Your kits split into OK, Due, Incomplete and Expired.                                                                                                                         |
| **Usage over time**   | Uses recorded per day or week, and by purpose. Choose the **Usage period**: **30 days**, **90 days** or **1 year**.                                                           |
| **Pinned groups**     | Groups you pinned, with their totals.                                                                                                                                         |
| **Expiring soon**     | Batches expiring within the due-soon window.                                                                                                                                  |
| **Rotate soon**       | Batches inside their item's rotate-soon window. See [Rotation](using-and-restocking.md#rotation).                                                                             |
| **Needs restock**     | Items below their minimum or flagged for restock.                                                                                                                             |
| **Needs first test**  | Items flagged **Needs first test**.                                                                                                                                           |

Every chart has **Show data**, which shows its numbers as a table.

![The dashboard in dark mode](../images/desktop-dashboard-dark.png)

### Customize the dashboard

1. Choose **Customize** on the dashboard.
2. Tick the widgets to show, and move them up or down.
3. Choose **Apply**.

Your layout is yours alone and follows you to all your devices.

"Due soon" and "expiring soon" use the collection's **Due-soon window (days)** (14 unless the owner
changed it in **Collection settings**).

## The items list

**Items** shows your items as a table (as cards on a phone).

![The items list](../images/desktop-items-light.png)

### Columns and sorting

The columns are **Item**, **Location**, **On hand**, **Next due**, **Expires** and **Changed**.
Click a column header to sort by it; click again to reverse. You can also pick **Sort by** and
**Direction** under **Filters**. Empty values (no location, nothing due, no expiry) always sort last.

### Search and filters

Type in the search box to find items by name, notes, tags and more. Open **Filters** to narrow the
list:

- **Location**: this location and everything inside it.
- **Category**
- **Tags**: choose several to show only items that have **all** of them.
- **Status**: Active, On order or Retired.
- **Consumable**: Yes or No.
- **Attention**: **Overdue**, **Due soon**, **Expiring soon**, **Expired** or **To restock**. These
  are the same rules the dashboard uses.
- **Kits only**

Active filters appear as chips above the list. Click a chip to remove that filter, or **Clear all**.

The dashboard tiles count checks and batches, while the list shows items, so a tile can show a
different number from the list it opens (for example, one item with two overdue checks).

If a search matches a very large number of items, only the first ones are shown, and the page says
so. Narrow the filters to see the rest.

### Work on many items at once

Tick items in the list (or the box at the top to select everything on the page). A bar appears with:

- **Add tags** / **Remove tags**, then **Change tags**.
- **Move to** a location or kit, then **Move**. See
  [Kits](kits.md#move-many-items-at-once).
- **Clear selection**.

### Export

**Export CSV** downloads exactly the list you see, with the current filters and sort. See
[Import and export](import-export.md).

## Saved views

A saved view keeps a set of filters and a sort under a name, for example "Car kit, expiring" or
"Everything to restock".

1. Set up the items list the way you want it.
2. Choose **Save view**.
3. Enter a **View title** and choose **Save view**.

The view appears in the sidebar under **Views** and in quick find. Views are personal: only you see
them, and they belong to the collection you made them in. Viewers can make views too.

Manage your views under **Appearance** › **Your views**: **Change title**, move up or down, or delete
(deleting a view is final). You can also make a view your **Start page**. You can keep up to 50 views
per collection.

## Quick find

Quick find jumps to anything: items and kits (an exact barcode match comes first), locations, kit
templates, groups, categories, tags, your saved views, actions (new item, new location, scan,
shopping, light/dark) and pages.

Open it with `Ctrl K` (`⌘ K` on a Mac), with `/` when you are not typing in a field, with the **Quick
find** box in the top bar, or with the search button on a phone.

Offline, quick find lists only pages.

## Keyboard shortcuts

| Keys                      | What it does                                                  |
| ------------------------- | ------------------------------------------------------------- |
| `Ctrl K` (`⌘ K` on a Mac) | Open quick find (also `/` when you are not typing in a field) |
| `↑` `↓`, `Home` `End`     | Move through the results                                      |
| `Enter`                   | Open the highlighted result or run the action                 |
| `Ctrl Enter`              | Show every matching item on the items list                    |
| `Esc`                     | Close quick find                                              |
