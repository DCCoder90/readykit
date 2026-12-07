# Single sign-on

readykit can sign people in with any OpenID Connect (OIDC) provider. It is optional: without it,
people sign in with an email address and a password. Both can be on at the same time.

- [How it works](#how-it-works)
- [Setting it up](#setting-it-up)
- [Who can get in](#who-can-get-in)
- [Existing local accounts](#existing-local-accounts)
- [Provider examples](#provider-examples)
- [Troubleshooting](#troubleshooting)

## How it works

- readykit uses the authorization code flow with PKCE and a nonce, as a confidential client (with a
  client secret).
- Endpoints and signing keys come from the provider's discovery document,
  `<OIDC_ISSUER>/.well-known/openid-configuration`. ID tokens must verify against the provider's
  keys (D-80).
- The display name is taken from `name`, then `preferred_username`, then the part of the email
  before `@`.
- The first person to sign in on a new instance becomes the instance admin, whether with a password
  or with SSO.

## Setting it up

1. At the provider, create an OIDC application (client) for readykit:
   - type: confidential / web application, authorization code flow;
   - redirect (callback) URI:

     ```text
     https://readykit.example.com/api/auth/callback/oidc
     ```

     That is `<APP_URL>/api/auth/callback/oidc`. The admin page shows the exact value.

   - scopes: `openid`, `profile`, `email`, plus whatever releases a group or role claim if you want
     to restrict access.

2. Configure readykit:

   ```yaml
   environment:
     APP_URL: https://readykit.example.com # required with SSO
     OIDC_ISSUER: https://auth.example.com/application/o/readykit/
     OIDC_CLIENT_ID: readykit
     OIDC_CLIENT_SECRET: change-me
     OIDC_PROVIDER_NAME: Example SSO # button: "Sign in with Example SSO"
     # optional: only members of one group
     # OIDC_SCOPES: openid profile email groups
     # OIDC_REQUIRED_CLAIM: groups
     # OIDC_REQUIRED_VALUE: readykit-users
   ```

3. Restart readykit and check **Admin**: it shows the issuer, the redirect URI, the access rule,
   whether auto-registration and local login are on, and how many accounts are connected. Secrets
   are never shown.

All variables are listed in [Configuration](configuration.md#single-sign-on-openid-connect).
`OIDC_ISSUER` must be the issuer exactly as the provider publishes it; a trailing slash is
removed before `/.well-known/openid-configuration` is appended.

## Who can get in

| Setting                                       | Effect                                                                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OIDC_AUTO_REGISTER=true` (default)           | Anyone the provider lets through (and who meets the required claim) gets an account on first sign-in, even while local registration is closed (D-82).                                             |
| `OIDC_AUTO_REGISTER=false`                    | Only people whose readykit account is already connected to the provider can sign in with it.                                                                                                      |
| `OIDC_REQUIRED_CLAIM` + `OIDC_REQUIRED_VALUE` | The ID token must carry this claim with this value. Checked at every sign-in, so removing someone from the group locks them out at their next sign-in (existing sessions run out normally, D-81). |
| `OIDC_DISABLE_LOCAL_LOGIN=true`               | Passwords are off: sign-in, registration and password changes go through the provider only, and the password endpoints answer 404 (D-84).                                                         |

How the required claim is matched:

- the claim is looked up by its exact name, so namespaced claims such as
  `https://readykit.example.com/roles` work (there are no dotted paths);
- a list matches when it contains the value; a string when it equals the value or is a space- or
  comma-separated list containing it; numbers and booleans by their text;
- the claims are read from the ID token, or from the userinfo response when the ID token carries no
  email.

Most providers need a scope or a mapping before groups appear in the ID token. Someone who is
turned away lands on the login page with a message saying their account is not allowed.

## Existing local accounts

A provider identity is never attached to an existing local account just because the email matches.
readykit does not verify email addresses, so whoever registered that local account might not own
the address (D-83). If you already have a local account:

1. sign in with your password;
2. go to **Settings › Single sign-on** and choose **Connect**;
3. sign in at the provider.

After that, either way of signing in works. Someone who tries SSO first with an email that already
has a local account sees an explanation on the login page instead.

## Provider examples

These are sketches; menu names change between provider versions. Replace `auth.example.com` and
the client details with your own.

### authentik

1. Create a provider of type **OAuth2/OpenID Provider**: client type _Confidential_, redirect URI
   `https://readykit.example.com/api/auth/callback/oidc` (strict). Then create an application
   `readykit` that uses it.
2. readykit:

   ```yaml
   OIDC_ISSUER: https://auth.example.com/application/o/readykit/
   OIDC_CLIENT_ID: <client id from authentik>
   OIDC_CLIENT_SECRET: <client secret from authentik>
   OIDC_PROVIDER_NAME: authentik
   ```

3. To restrict access, either bind a group or policy to the application in authentik (people who
   are not allowed never reach readykit), or use the `groups` claim that authentik's default
   `profile` scope mapping includes:

   ```yaml
   OIDC_REQUIRED_CLAIM: groups
   OIDC_REQUIRED_VALUE: readykit-users
   ```

### Keycloak

1. In your realm, create a client: client type _OpenID Connect_, **Client authentication** on,
   **Standard flow** on, valid redirect URI `https://readykit.example.com/api/auth/callback/oidc`.
   Copy the secret from the **Credentials** tab.
2. readykit:

   ```yaml
   OIDC_ISSUER: https://auth.example.com/realms/example
   OIDC_CLIENT_ID: readykit
   OIDC_CLIENT_SECRET: <client secret>
   OIDC_PROVIDER_NAME: Keycloak
   ```

3. To restrict by group, add a **Group Membership** mapper to the client's dedicated scope, with
   token claim name `groups`, **Full group path** off and **Add to ID token** on. Then:

   ```yaml
   OIDC_REQUIRED_CLAIM: groups
   OIDC_REQUIRED_VALUE: readykit-users
   ```

   A realm role works the same way with a **User Realm Role** mapper (claim name, for example,
   `roles`, added to the ID token).

### Auth0

1. Create an application of type **Regular Web Application**. Add
   `https://readykit.example.com/api/auth/callback/oidc` to **Allowed Callback URLs**.
2. readykit:

   ```yaml
   OIDC_ISSUER: https://your-tenant.us.auth0.com/
   OIDC_CLIENT_ID: <client id>
   OIDC_CLIENT_SECRET: <client secret>
   OIDC_PROVIDER_NAME: Auth0
   ```

3. Auth0 only puts custom claims into the ID token under a namespaced name. To restrict by role,
   add a post-login Action that sets one:

   ```js
   exports.onExecutePostLogin = async (event, api) => {
   	const roles = event.authorization?.roles ?? [];
   	api.idToken.setCustomClaim('https://readykit.example.com/roles', roles);
   };
   ```

   and in readykit:

   ```yaml
   OIDC_REQUIRED_CLAIM: https://readykit.example.com/roles
   OIDC_REQUIRED_VALUE: readykit-user
   ```

## Troubleshooting

| Symptom                                          | Check                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| readykit does not start, "APP_URL must be set …" | SSO needs `APP_URL`, because the redirect URI is built from it.                                                                                                     |
| The provider says the redirect URI is invalid    | It must be exactly `<APP_URL>/api/auth/callback/oidc`, scheme and host included. Compare with the admin page.                                                       |
| "Your account … is not allowed to use readykit"  | Decode an ID token (for example in the provider's token preview) and check that the claim is there under that exact name. Add the scope or mapper that releases it. |
| "An account with this email already exists"      | A local account with the same email exists. Sign in with the password and connect it under **Settings › Single sign-on**.                                           |
| "There is no readykit account for you yet"       | `OIDC_AUTO_REGISTER` is `false`, so the provider cannot create accounts.                                                                                            |
