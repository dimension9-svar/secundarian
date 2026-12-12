# One login with Google, and checkout without a Shopify account

The site's own account system is the only login. Shoppers sign in with email
and password or with Google, and checkout hands the bag to Shopify's hosted
checkout with their email filled in, as a guest checkout.

## 1. Database

Run the new migration (adds `admin_users.google_sub` and
`product_variants.shopify_variant_id`):

```bash
npm run db:migrate
```

## 2. Google sign-in

1. In Google Cloud Console, create an OAuth client of type **Web application**.
2. Authorized JavaScript origin: the site's origin, e.g. `https://secundarian.co.za`.
3. Authorized redirect URI: `https://secundarian.co.za/api/auth/google/callback`
   (add `http://localhost:3000/api/auth/google/callback` for local dev).
4. Publish the OAuth consent screen.
5. Set these environment variables (Vercel project settings and `.env.local`):

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
APP_URL=https://secundarian.co.za   # optional; defaults to the request origin
```

Until both Google variables are set, the "Continue with Google" button stays hidden.

How accounts are matched:

- A Google account that signed in before signs straight in.
- A Google email that matches an existing **customer** account is linked to it.
- A Google email that matches a **staff or admin** account is refused; staff keep
  password sign-in at `/admin/login`.
- Otherwise a new customer account is created. It has no password, so password
  sign-in can never succeed for it.

## 3. Shopify checkout

1. In Shopify admin, **Settings → Customer accounts**: make sure accounts are
   **not required** at checkout. If they are required, Shopify will still ask the
   shopper to sign in or create a Shopify account, whatever the site sends.
2. In the site admin, **Store**: choose Shopify and enter the store domain and a
   Storefront API access token.
3. For every product variant, fill in **Shopify variant ID**
   (`gid://shopify/ProductVariant/…`). Checkout refuses a bag that holds an
   unmapped variant.

At checkout the site creates a Storefront API cart with the lines and
`buyerIdentity.email` (the signed-in shopper's email), then redirects to the
cart's `checkoutUrl`. Shoppers who aren't signed in check out as guests.
