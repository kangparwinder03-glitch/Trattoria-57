# Loyalty card in Apple Wallet: setup

The card, its barcode and its updates are built (`supabase/functions/t57-takeway/wallet.ts`). It stays switched off, and no
"Add to Apple Wallet" button shows anywhere, until Apple's certificate is added. No secrets are copied or pasted by anyone.

## Switch it on (once, about 5 minutes)

1. Merge and deploy this function first, then download the signing request:
   https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway?a=walletcsr
   It saves `Trattoria57Wallet.certSigningRequest`. The private key is made and kept, encrypted, in the database (`walletkey/main`).
2. https://developer.apple.com/account/resources/identifiers/list/passTypeId → **+** → **Pass Type IDs** → description
   `Trattoria 57 loyalty card`, identifier `pass.uk.co.trattoria57.loyalty` → Register.
3. Open that Pass Type ID → **Create Certificate** → upload the file from step 1 → **Download** `pass.cer`.
4. Put the certificate in `wallet-cert.ts` as base64 (`base64 -w0 pass.cer`) and merge. It is a public certificate, not a secret.
5. Check: `?a=menu` says `"wal":true`, then open trattoria57.co.uk/card.html on an iPhone and add the card.

## Every year

The certificate runs out after about a year (the date is on it in the Apple account). Cards already in Wallet keep scanning, but
points stop updating and new cards can't be added. Repeat steps 1, 3 and 4 with the same Pass Type ID.

If the Supabase service role key is ever replaced, the saved private key can't be read any more: delete the `walletkey/main` row
and repeat the same steps. Cards customers already have then need adding again to get updates.

## How updates work

The regular check (`?a=rescue`, every few minutes) looks for cards whose points changed, or a change to the loyalty % or points
settings, and tells Apple. The phone fetches the new card and shows "You now have 735 points at Trattoria 57".
Customers can also refresh it themselves: open the card → ⋯ → Pass Details → pull down.

Test: `deno run -A tools/wallet-test.ts` (needs openssl). Pictures: `wallet-pics.ts`.
