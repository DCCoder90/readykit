# Import and export

You can download your items as a CSV file that opens in any spreadsheet app, and add or update many
items at once from a CSV file. Both live on the **Items** page.

## Export the items list

1. Open **Items** and set any search, filters and sort you want.
2. Choose **Export CSV**.

The file contains exactly the list you see, up to 10,000 rows. It opens in Excel, LibreOffice,
Numbers or Google Sheets. Dates are written as `YYYY-MM-DD`. Text that a spreadsheet app would run as
a formula (starting with `=`, `+`, `-` or `@`) is written with a leading `'`, so it shows as plain
text.

The columns are listed in the [column reference](#column-reference).

## Import items from a CSV file

Import adds new items and updates existing ones. You see exactly what will happen before anything is
saved. You need to be an owner or editor of the collection.

![Importing items](../images/desktop-import-light.png)

1. Open **Items** and choose **Import CSV**.
2. If you are starting from scratch, choose **Download a template**: a file with the column names
   and one example row. Fill it in with your spreadsheet app and save it as CSV.
3. Choose the file under **CSV file**, or paste the text under **Or paste CSV**.
4. Choose **Preview**.
5. Read the preview. It shows how many rows are **to create**, **to update**, **unchanged** and
   **with errors**, which new locations, categories and tags will be made, which columns are not
   imported, and what each row will do (**Create**, **Update** with the changed fields,
   **Unchanged** or **Error**).
6. If everything looks right, choose **Import N rows**.

Nothing is saved until you choose **Import N rows**. The easiest way to edit many items is to export, change
the file in a spreadsheet app, and import it back.

### How rows match existing items

- With an `id` column, a row updates the item with that id. The id must exist in this collection.
- Without an id, a row matches an item with the same **name** in the same **place**: the same
  `location` path, or the same kit in `in_kit`. Case does not matter. If the file has neither a
  `location` nor an `in_kit` column, rows match by name alone.
- A row that matches nothing creates a new item.
- If a row matches more than one item, or two rows point at the same item, that is an error. Add the
  `id` column to tell them apart.

### What an update changes

- Only the columns in your file change. Leave a column out and that field stays as it is.
- An empty cell in a column you did include clears that field.
- A row that would change nothing is "unchanged" and is not written. Importing the same file twice,
  or importing an export straight back, changes nothing and adds no history.

### What gets created

- **Locations**: a `location` such as `House / Basement / Shelf 2` is a path. Any part that does not
  exist yet is created (as an area).
- **Categories** and **tags** that do not exist yet are created. Tag names match regardless of case
  and accents.
- **Kits**: `in_kit` puts the item inside the kit with that name. The kit must already exist, or be
  created by an **earlier** row in the same file (with `is_kit` set to yes).

### Batched items

When the import creates a batched item (`tracking` is `batched`), its `quantity` and `expiry` become
its first batch. On an existing batched item, `quantity` and `expiry` are ignored, with a note in
the preview: change batches one by one on the item page.

### Errors block the whole import

If any row has an error, nothing is imported. Fix those rows and choose **Preview** again. The
preview tells you what is wrong with each row, for example "name is required" or "expiry must be a
YYYY-MM-DD date".

An import can hold up to 5,000 rows.

## Column reference

Only `name` is required. Column names are not case-sensitive, and the order does not matter. Columns
that readykit does not know are listed in the preview and ignored.

| Column            | Export | Import | Meaning                                                                                    |
| ----------------- | :----: | :----: | ------------------------------------------------------------------------------------------ |
| `id`              |  yes   |  yes   | readykit's id for the item. Use it to update a specific item.                              |
| `name`            |  yes   |  yes   | The item's name. Required.                                                                 |
| `is_kit`          |  yes   |  yes   | Whether the item is a kit. Yes/no.                                                         |
| `consumable`      |  yes   |  yes   | Whether the item is consumable. Yes/no. A kit cannot be consumable.                        |
| `status`          |  yes   |  yes   | `active`, `on_order` or `retired`.                                                         |
| `tracking`        |  yes   |  yes   | `simple` or `batched`.                                                                     |
| `quantity`        |  yes   |  yes   | How many. For a new batched item, the quantity of its first batch.                         |
| `unit`            |  yes   |  yes   | The counting unit, for example `ea`, `L` or `gal`.                                         |
| `min_quantity`    |  yes   |  yes   | **Minimum to keep**. Empty means no minimum.                                               |
| `location`        |  yes   |  yes   | Location path, parts separated by `/`, for example `House / Pantry`.                       |
| `in_kit`          |  yes   |  yes   | Name of the kit the item is inside. An item is either in a location or in a kit, not both. |
| `category`        |  yes   |  yes   | Category name.                                                                             |
| `tags`            |  yes   |  yes   | Tag names separated by `;` (commas work too), for example `72h; car`.                      |
| `notes`           |  yes   |  yes   | Notes.                                                                                     |
| `next_due`        |  yes   |   no   | The item's next inspection due date.                                                       |
| `earliest_expiry` |  yes   |   no   | The earliest expiry of its batches.                                                        |
| `restock_flag`    |  yes   |  yes   | **Needs restock**. Yes/no.                                                                 |
| `updated_at`      |  yes   |   no   | When the item last changed (UTC).                                                          |
| `expiry`          |   no   |  yes   | For a new batched item, the expiry of its first batch, as `YYYY-MM-DD`.                    |

Yes/no columns accept `yes`/`no`, `y`/`n`, `true`/`false` or `1`/`0`. Numbers may use a decimal
point or a decimal comma, and cannot be negative.

The import cannot set sizes, purposes, batches beyond the first, inspection points, photos or
barcodes. Add those on the item page.

For scripts, the same import is available through the API; see the
[API documentation](../developer/api.md).
