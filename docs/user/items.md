# Items

An item is anything you keep track of: a water jug, a box of AA batteries, a flashlight, a tent.
This page covers adding and editing items, stock and expiry dates, units, tags, photos, barcodes,
history and the trash. Kits (items that hold other items) have [their own page](kits.md).

## Add an item

1. Choose **New item** in the top bar (on a computer), **Add item** on the dashboard, or **Add item
   here** on a location page.
2. Fill in the form (the fields are explained below). Only **Name** is required.
3. Save.

To change an item later, open it and choose **Edit**.

### The item form

| Field                             | What it is for                                                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Name**                          | What you call it, for example "Canned beans".                                                                                                                             |
| **Purpose**                       | Why you keep it, in a few words.                                                                                                                                          |
| **Where is it?**                  | **In a location** (pick the **Location**, or **Not placed yet**) or **Inside a kit** (pick the **Kit**).                                                                  |
| **Category**                      | One category per item, for example "Food" or "Lighting".                                                                                                                  |
| **Status**                        | **Active**, **On order** or **Retired**. See [Status](#status).                                                                                                           |
| **Tags**                          | Any number of labels. See [Tags](#tags).                                                                                                                                  |
| **Stock**                         | **Simple count** or **Batches (with expiry dates)**. See [Simple and batched items](#simple-and-batched-items).                                                           |
| **Counting unit**                 | What you count: `ea`, `L`, `gal`, `can`… Suggestions appear as you type.                                                                                                  |
| **Quantity**                      | How many you have (simple items only).                                                                                                                                    |
| **Size of one** and **Size unit** | How much one unit holds, for example `0.5` and `L` for a 0.5 L bottle. Optional. See [Units and sizes](#units-and-sizes).                                                 |
| **Minimum to keep**               | The least you want on hand. Below it, the item goes on the [shopping list](using-and-restocking.md#the-shopping-list), and if it is in a kit, the kit becomes incomplete. |
| **Rotate-soon window (days)**     | How many days before expiry the item should show up under **Rotate soon**. See [Using and restocking](using-and-restocking.md#rotation).                                  |
| **Flags**                         | **Needs restock** (with a **Restock reason**), **Consumable**, **Needs first test**, and **This is a kit (holds other items)**.                                           |
| **Notes**                         | Anything else.                                                                                                                                                            |

## Simple and batched items

Choose how readykit counts the stock of an item under **Stock**:

- **Simple count**: one quantity you adjust by hand. Good for gear such as flashlights or tarps.
- **Batches (with expiry dates)**: each purchase is a batch with its own quantity and expiry. The
  item's quantity is the sum of its batches. Good for food, water, batteries and anything else that
  expires.

You can switch later. Switching from simple to batched turns the current quantity into one batch
(without dates). Switching from batched to simple adds up the batches into one quantity and moves
the batches to the trash.

### Batches

On a batched item's page, the **Batches** section lists every batch with its quantity and expiry.

To add one, open **Add batch** and fill in what you know:

- **Quantity**
- **Acquired on**, with an **Acquired date precision** of **Exact day**, **Month** or **Year** (handy
  when you only remember roughly when you bought something)
- **Printed expiry**: the date on the package
- **Estimated expiry**: your own guess, when there is no printed date
- **Opened on**
- **Price**, **Currency** and **Vendor**
- **Notes**

The printed expiry wins when both are set. A batch that only has an estimated expiry is marked
"estimated". To change or delete a batch, open **Edit batch** under it. Each batch can also have its
own photos and files (a receipt, for example).

Opening a package does not change its expiry automatically. If opened food keeps for less time,
change the batch's estimated expiry yourself.

## Units and sizes

The **Counting unit** is what you count. The optional **Size of one** says how much each one holds.
With both, readykit shows a **Total amount**: 6 bottles with a size of 1.5 L make 9 L.

If the counting unit is already a measure (for example `gal` or `L`), the quantity itself is the
amount, and you can leave the size empty.

Amounts are shown in **your** units, set under **Your settings**: **Metric** or **Imperial (US)**.
Someone who prefers metric sees a 5 gal jug as about 18.9 L; someone using US units sees gallons.
Each person picks their own, so a shared collection works for both.

Totals by unit also appear on location pages and in [groups](groups.md).

## Consumable

Tick **Consumable** for things that are used up over time: food, water, batteries, fuel. Only
consumable items have a **Use** button (see
[Using and restocking](using-and-restocking.md#record-use)). Tools and gear stay non-consumable:
you inspect them, you do not use them up.

On a new item, choosing **Batches (with expiry dates)** ticks **Consumable** for you, until you
change the box yourself. Kits are never consumable, but the items inside them can be.

## Status

- **Active**: the normal state.
- **On order**: you have ordered it but it has not arrived. You can leave it **Not placed yet**.
- **Retired**: you no longer rely on it, but want to keep its record. Retired items are left out of
  the overdue, due, expiring, rotate and restock lists, of kit checks and of group totals.

## Tags

Tags are free-form labels, for example "72h", "car" or "winter". An item can have any number.

- In the item form's **Tags** field, start typing. Suggestions appear as you type; **Enter** or a
  comma adds a tag.
- A name that does not exist yet becomes a new tag when you save (it is marked "new").
- Names match regardless of case and accents, so typing "cafe" reuses an existing "Café".
- Click a tag on an item's page to see every item with that tag.

To tag many items at once, tick them on the **Items** list and use **Add tags** or **Remove tags**,
then **Change tags**.

**Categories and tags** (in the Organize section) lists every category and tag, where you can add,
rename, recolour and delete them.

## Photos and files

Every item, location, batch and inspection has a **Photos and files** section.

1. Pick a **Type**: **Photo**, **Manual**, **Receipt** or **Other**.
2. Choose **Add photos or files** and pick the files, or choose **Take photo** to use the camera.

**Take photo** opens the camera inside readykit. Press **Take photo** for each picture; each one is
uploaded as you go, so you can photograph a shelf, a tote and its label in a row. Choose **Done** when
finished. The camera needs HTTPS (or `localhost`) and your permission. Where readykit cannot use it,
**Take photo** opens your phone's camera app instead and adds the picture when you return.
**Add photos or files** always offers your photo library and files.

Accepted files are JPEG, PNG, WebP, GIF, PDF and plain text. iPhone photos (HEIC) are converted in
your browser before upload, and large photos are made smaller. The first photo becomes the **Main
photo**. The server sets the largest file size it accepts.

**Keep offline** stores a file on your devices for use without a connection (for example a
generator manual). See [Phone and offline](phone-and-offline.md#files-offline).

## Barcodes on an item

An item can have several barcodes; scanning any of them opens the item.

- To add one by hand, type it into the **Barcode** box on the item page and choose **Add barcode**.
- To add one by scanning, see [Scanning](scanning.md).
- **Remove** takes a code off the item.

A code can be on only one item in a collection, so a scan always has one answer. If you try to add a
code another item already has, readykit names that item. Items in the trash keep their codes.

## History

Every change is recorded: who did what and when, with the fields before and after. You find it:

- at the bottom of each item's page (**History**), and
- for the whole collection under **History** (in the Organize section).

Uses, inspections, moves, deletions and restores are recorded too.

## Trash and restore

**Delete item** moves the item to the **Trash**; it does not disappear. Deleting a kit moves its
contents to the trash with it.

On the **Trash** page:

- **Restore** brings something back, as it was. A kit comes back with the contents that were
  deleted together with it.
- **Delete permanently** removes it for good, including its photos and files. This cannot be undone.

Something that was inside a deleted kit or location can only be restored after its kit or location
is restored.
