# Kits

A kit is a bag, box or case that you grab and go with, or keep ready as a set: a go bag, a car kit,
a first-aid box, a power-outage box. readykit tells you whether each kit is complete, whether
anything in it has expired, and whether any of its checks are due.

![A kit page](../images/desktop-kit-light.png)

## Kit or location?

Both hold items, but they answer different questions.

- A **location** is a place: "Basement shelf", "Garage". It answers "where is it?". A location has
  no idea what it should contain.
- A **kit** is a thing that holds other things: "Go bag", "Car kit". It is itself an item, so it sits
  in a location (or inside another kit), can have inspection points and photos, and can be moved as
  one piece. Most importantly, a kit is **checked**: readykit compares what is in it against what
  should be in it.

Use a location for where things are stored and a kit for a set of things that must be complete.

## Make a kit

1. Create an item (or edit an existing one), for example "Go bag".
2. Under **Flags**, tick **This is a kit (holds other items)**.
3. Place the kit itself in a location under **Where is it?**, and save.

The **Kits** page (in the Plan section) lists all your kits. It is the items list with the **Kits
only** filter on.

## Put items in a kit

There are three ways:

- On the kit's page, choose **Add an item to this kit** to create a new item already inside it.
- Edit an existing item, choose **Inside a kit** under **Where is it?**, and pick the **Kit**.
- Move many items at once from the items list (see [below](#move-many-items-at-once)).

Kits can hold other kits. A kit's checks include everything inside it, at any depth.

## Minimums are the checklist

Each item in a kit can have a **Minimum to keep**. That minimum is the kit's checklist: the kit is
complete when every item holds at least its minimum.

The **Kit status** section of the kit page shows:

- **N items below their minimum**, with "have of minimum" for each one, for example "2 of 4".
- Or, when nothing is short, "All N items are at or above their minimum."
- "N items have no minimum, so they are not checked." Items without a minimum never make a kit
  incomplete; set one if the item matters.
- **Expired contents**: batches inside the kit that are past their expiry.
- **Due inspections**: checks on the kit or its contents that are due today or overdue.

### Expired stock does not count

When readykit checks a minimum, it counts only stock that has **not** expired. If a go bag should
hold 4 water pouches and 2 of them expired last month, the bag holds 2 usable pouches and is short.
A batch that expires today still counts.

Items without an expiry date always count in full.

### Set minimums to current counts

Typing a minimum on every item is tedious. When the kit is packed the way you want it:

1. Open the kit's page.
2. Open **Set minimums to current counts**.
3. Choose **Set minimums to current counts**.

Each item's minimum becomes what it holds now, so the kit page shows anything that drops below it
later. A few rules:

- Only items **without** a minimum get one, unless you tick **Replace existing minimums** (this box
  appears once some items already have a minimum). Then every item's minimum is set to its current
  count.
- Items that hold nothing are skipped.
- Expired batches are included in the count: they still say what a full kit holds.

To change a single minimum, edit that item.

Minimums also feed the [shopping list](using-and-restocking.md#the-shopping-list): when an item in a
kit drops below its minimum, it is added there automatically.

## Templates (optional)

Most kits only need minimums. A **kit template** is for kits you build to a standard, more than
once: one go bag per person, a car kit for each vehicle.

A template is a list of **Required contents**. Each line has a label, a **Required** amount, and
criteria that pick which contents count for it: **Name contains**, a **Tag** and/or a **Category**.
Contents must meet all the criteria a line sets. Expired stock does not count.

### Create a template

- **From a kit:** on a kit's page, open **Save contents as template**, enter a **Template name**, and
  choose **Save contents as template**. The template lists the kit's items at their minimums (or
  their current count when they have none), each matched by name. The kit keeps its minimums and is
  not linked to the new template.
- **From scratch:** open **Kit templates** (in the Plan section) and choose **New kit template**.

Because lines made from a kit match by name, readykit refuses to save a template when one item's
name is contained in another's (for example "Batteries" and "Batteries AA"): rename one first.

### Use a template

Edit a kit and pick it under **Kit template** (the field appears once a template exists). The kit
page then shows **Checklist:** with the template's name, and a line for each requirement with a tick
or a cross and "have / required". An unmet line makes the kit incomplete, just like an item below
its minimum.

A template page lists the kits using it. A template in the trash stops counting until restored.

## Kit status

Every kit has one status, the worst that applies:

| Status         | Meaning                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ |
| **Expired**    | Something inside has a batch past its expiry that still holds stock.                             |
| **Incomplete** | An item is below its minimum, or a template line is unmet (counting only non-expired stock).     |
| **Due**        | An inspection on the kit or anything inside it is due today or overdue. Due soon does not count. |
| **OK**         | None of the above.                                                                               |

To clear a status, fix the cause: replace or use up the expired batch, restock the short item, or
record the inspection. Retired items inside a kit are not checked.

Kits that are not OK appear on the dashboard under **Kits needing attention**, in the **Kits by
status** chart, and in [reminder digests](reminders.md).

## Move many items at once

Packing a new kit, or reorganising a shelf:

1. Open **Items**.
2. Tick the items you want to move (or the box at the top to select all on this page).
3. In the bar that appears, choose a location or kit under **Move to**.
4. Choose **Move**.

Each item is moved exactly as if you had moved it alone, with a history entry. Either all the moves
succeed or none do; for example, a kit cannot be moved inside itself.
