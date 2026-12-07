# Using and restocking

Consumables get used: you eat the canned beans, burn the fuel, put the AA batteries in a radio.
readykit records what you use, suggests what to rotate before it expires, and keeps a shopping list
that fills itself.

## Record use

Only items marked **Consumable** can be used (see [Items](items.md#consumable)). On such an item, if
there is stock, the item page has a **Use** button.

1. Open the item and choose **Use**.
2. Enter how much you used:
   - On a **simple** item, enter the **Quantity**.
   - On a **batched** item, readykit asks **Which batch did you use?** and lists every batch with
     stock, earliest expiry first. Enter the amount next to each batch you took from. Nothing is
     pre-selected: you always choose the batch yourself, so the right expiry dates stay on record.
3. Choose a **Reason**: **Trip / used**, **Rotation**, **Expired, disposed of**, **Damaged**,
   **Given away** or **Other**.
4. Optionally add **Notes**, and tick **Add a replacement to the shopping list**.
5. Choose **Record use**.

You cannot use more than a batch (or a simple item) holds. Each use is listed under **Recent use** on
the item page and counted in the dashboard's usage chart.

Tools and other gear are not consumable, so they have no **Use** button. Record checks on them with
[Inspect](inspections.md#inspect-an-item) instead. If an item should be usable, edit it and tick
**Consumable**.

## Rotation

Rotation means using up the oldest stock before it expires, and replacing it.

Set a **Rotate-soon window (days)** on a batched item, for example 60. Each batch then appears on
the dashboard under **Rotate soon** once its expiry is within that many days.

Choosing a batch on the **Rotate soon** list opens the **Use** page with the reason **Rotation**
already chosen and **Add a replacement to the shopping list** already ticked. (For an item that is
not consumable, it opens the item instead.)

If an automatic shopping row already asks for the item, no extra replacement row is added.

## The restock flag

Tick **Needs restock** on an item (under **Flags** in the item form) when it needs replacing for any
reason: a torn tarp, a flashlight that flickers. Add a **Restock reason** if you like. The item then
shows a **Restock** badge, appears under **Needs restock** on the dashboard and in the **To restock**
filter, and is added to the shopping list. Untick it when the problem is solved.

## Minimums

**Minimum to keep** on an item is the least you want on hand. When the stock drops below it, the
item is added to the shopping list for the difference. Only stock you have counts; for kit checks,
expired stock does not count either (see [Kits](kits.md#expired-stock-does-not-count)).

## The shopping list

**Shopping** (in the bottom bar on a phone) is your shopping list.

![The shopping list on a phone](../images/phone-shopping.png)

Rows come from two places:

- **Auto** rows: readykit adds one when an item drops below its minimum (reason **Below minimum**)
  or is flagged **Needs restock** (reason **Marked for restock**). There is at most one auto row per
  item, and it updates itself as stock changes.
- **Added** rows: things you add yourself with **What**, an optional **Quantity**, and **Add to
  list**, plus the replacements you ask for when you record a use.

Each open row has two buttons:

- **Bought**: you bought it.
- **Dismiss**: you do not need it after all.

Bought and dismissed rows move to **Bought and dismissed**, where **Put back** reopens them.

### Rules that matter

- **Bought does not change your stock.** Add the new batch or update the quantity on the item when
  you put things away. That is what makes the need go away.
- **Auto rows clear themselves.** When the stock is back at the minimum, or you untick **Needs
  restock**, or the item is retired or deleted, its auto row is closed for you.
- **A closed auto row stays closed while the need lasts.** If you mark an auto row bought or
  dismissed, readykit does not add it again for the same shortage. Once the item is back at its
  minimum, the next shortage gets a fresh row.
