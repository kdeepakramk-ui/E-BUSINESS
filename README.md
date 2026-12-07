# E-BUSINESS

## Local development

The web app is split into `client/` (React + Vite) and `server/` (Express + MongoDB).

1. Copy `server/.env.example` to `server/.env` and set `JWT_SECRET`, `ADMIN_EMAIL`,
   `ADMIN_PASSWORD`, and `MONGODB_URI`. Keep `.env` files private.
2. Copy `client/.env.example` to `client/.env` for local development. Set
   `VITE_API_URL` in Vercel to your deployed backend URL ending in `/api`.
3. Start the API:

   ```powershell
   cd server
   npm install
   npm start
   ```

4. In another terminal, start the frontend:

   ```powershell
   cd client
   npm install
   npm run dev
   ```

The API health endpoint is `/health`. The frontend uses `VITE_API_URL` for the
API base URL; set it to `https://<your-api-host>/api` when deploying.

## Included module workflows

- POS product search/barcode entry, thumbnail layout, held orders, discounts,
  split tender records, customer credit, tax, invoice history, returns, and
  browser print / Save as PDF.
- Product and barcode management, CSV import/export, price labels, purchases,
  stock movements, physical counts, and loss/damage adjustments.
- Customer/supplier records, quotations, credit payments, scheduled category
  promotions, sales/tax/profit reports, cash closing, store settings, and
  admin-managed cashier/manager accounts.

Payment methods are recorded only; this version does not charge cards. Printing
uses the browser and does not directly control ESC/POS hardware. SMTP invoice
email and database reset are not enabled yet; backups are downloaded as JSON.
MongoDB transactions require a replica set (MongoDB Atlas clusters support it).

## Deployment

- Deploy `server/` as a Render Web Service with `npm install` and `npm start`.
  Configure `PORT`, `MONGODB_URI`, `MONGODB_DATABASE`, `JWT_SECRET`,
  `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `CORS_ORIGIN` in the service environment.
- Deploy `client/` on Vercel and set `VITE_API_URL` to the Render URL ending in
  `/api`.
- In MongoDB Atlas, allow network access only from the backend's egress IPs
  where possible. Do not commit credentials or paste them into chat.