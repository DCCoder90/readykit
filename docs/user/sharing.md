# Sharing

A collection can have several members: the rest of your household, the people who share a cabin, a
team. Each member has a role that decides what they can do.

## Roles

| Role       | Can do                                                                                                                                                                                    |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner**  | Everything an editor can, plus **Collection settings**: the collection's name, time zone, units, due-soon window, reminder time and notifiers, and adding, changing and removing members. |
| **Editor** | Add, change, move, use, inspect and delete items, locations, kits, groups, templates, categories and tags; manage the shopping list; import; restore from the trash.                      |
| **Viewer** | Look at everything, export CSV, use quick find, make their own saved views and calendar link, and use the offline copy. A viewer cannot change anything.                                  |

The person who creates a collection is its owner. A collection always needs at least one owner.

## Add a member

Only owners can add members. The other person needs an account on the same readykit server first;
there are no email invitations.

1. Open **Collection settings** and scroll to **Members**.
2. Enter the person's **Email** (the one they signed up with).
3. Choose their **Role**: **Editor**, **Viewer** or **Owner**.
4. Choose **Add member**.

If readykit says "No account with that email. They need to sign up first.", ask them to create an
account (or ask the server administrator to allow sign-ups).

To change someone's role, pick the new role next to their name and choose **Save**. **Remove** takes
them out of the collection. When someone leaves, their calendar link and API tokens for that
collection stop working.

The collection is invisible to people who are not members: to them, its pages and QR labels simply
do not exist.

## API tokens

API tokens let scripts, dashboards, home automation and other tools read or change your inventory
through readykit's API.

1. Open **Your settings** and find **API tokens**.
2. Under **Collection**, choose one collection or **All my collections**.
3. Enter a **Name** that says what the token is for.
4. Choose the **Access**: **Read only** or **Read and write**.
5. Choose **Create token**, and copy the token right away. It is not shown again.

A token can never do more than you can: a viewer's token cannot change anything, and a token stops
working in a collection you leave. **Revoke** turns a token off for good. The list shows when each
token was last used.

For what the API can do, see the [API documentation](../developer/api.md).
