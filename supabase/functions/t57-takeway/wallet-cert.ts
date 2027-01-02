// The restaurant's Apple Wallet certificate (the .cer file Apple gives after the signing request is uploaded, as base64).
// It is a public certificate, not a secret: the private key that goes with it never leaves the database (see wallet.ts).
// Empty = Apple Wallet is switched off everywhere. How to fill it in, and renew it each year: website/WALLET-SETUP.md
export const PASS_CER = "";
