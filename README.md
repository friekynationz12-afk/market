<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/a6374e5d-34bb-4cfd-ba5d-264e24164457

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Admin API deployment

The public storefront is deployed to GitHub Pages. Admin passcode verification is
handled by the Express API in `server.ts`, so it must also be running on a Node.js
host. To deploy that API on Render:

1. Create a Render web service from this repository using the included
   `render.yaml` Blueprint.
2. In Render, set the required `ADMIN_PASSCODE` environment variable to a
   passcode you choose. Do not put the passcode in this repository. A passcode
   claimed in a development server's memory is not carried to Render.
3. Add `api.kisakyemarket.online` as a custom domain to the Render service and
   configure the DNS record Render provides.
4. Keep `https://kisakyemarket.online` in `ALLOWED_ORIGINS`; the Pages workflow
   builds the storefront to use `https://api.kisakyemarket.online` for the
   authenticated API requests.

The service remains protected by verified Firebase admin authentication and
server-side passcode verification. Optional Ssentezo secrets can be added to
the Render service when enabling subscription payments there.
