# FunnelSleuth User Manual

**FunnelSleuth** is an automated conversion-funnel auditor. You submit a landing or pricing page URL, complete a \$1.00 Stripe Test Mode checkout, and FunnelSleuth launches a headless Chromium browser to inspect conversion CTAs, JavaScript console/runtime errors, broken network requests, and a visual viewport screenshot.

---

## 1. Prerequisites & Setup

1. **Node.js (v18+)** installed (`node -v` to verify).
2. **Dependencies installed:**
   ```bash
   npm install
   ```
3. **Environment variables configured in `.env`:**
   Copy `.env.example` to `.env` (if not already present) and add your **Stripe Test Mode** keys from the [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys):
   ```ini
   PORT=3000
   STRIPE_SECRET_KEY=sk_test_yourTestSecretKeyHere
   STRIPE_PUBLISHABLE_KEY=pk_test_yourTestPublishableKeyHere
   BASE_URL=http://localhost:3000
   ```

---

## 2. Starting the Server

Run the server from the project root:

```bash
node server.js
```

You should see:
```text
FunnelSleuth server running at http://localhost:3000 (port 3000)
```

> **Note (Git Bash on Windows):** If you see `bash: node: command not found`, run `source ~/.bashrc` or open a new terminal tab so your `PATH` includes Node.js.

Open **http://localhost:3000** in your browser.

---

## 3. How to Run an Audit

### Step 1: Enter Your Target URL
1. On the home page (`http://localhost:3000`), enter the landing or pricing page URL you want to audit (for example, `https://example.com` or `https://your-site.com`).
2. Click **Run Checkout Audit ($1)**.
3. FunnelSleuth creates a Stripe Test Checkout session and redirects you to the Stripe-hosted payment page.

### Step 2: Complete Stripe Test Checkout
On the Stripe Checkout page, enter any test email and use Stripe's official **test card**:
- **Card number:** `4242 4242 4242 4242`
- **Expiration date:** Any future date (e.g., `12/28`)
- **CVC:** `123`
- **ZIP / Postal code:** `90210` (or any valid format for the selected country)

Click **Pay** — no real money is charged in Test Mode.

### Step 3: View Your Audit Report
After payment succeeds, Stripe automatically redirects you to `/success.html?session_id=...`.
1. FunnelSleuth verifies `payment_status === 'paid'` with Stripe.
2. Headless Chromium navigates to your target URL (`1280×800` viewport, up to 15 seconds).
3. The report dashboard renders automatically.

---

## 4. Reading the Audit Report

- **Funnel Health Badge:**
  - **PASS:** Page loaded cleanly with 0 console/JS errors, 0 broken network requests, and at least 1 detected conversion CTA.
  - **WARNING:** Page loaded, but has console errors, failed network requests, or no obvious pricing/checkout CTA buttons.
  - **FAIL:** Target page failed to load (HTTP 4xx/5xx or timeout), had uncaught JS runtime exceptions, or combined console and network errors.
- **Viewport Visual Verification:** Shows a `1280×800` PNG screenshot of how the page rendered above the fold.
- **Detected Pricing & Checkout CTAs:** Lists visible buttons and links matching conversion keywords (`Buy`, `Checkout`, `Pricing`, `Get Started`, `Subscribe`, `Cart`, etc.).
- **Console & JavaScript Runtime Errors:** Displays `console.error` messages and uncaught `pageerror` exceptions with their source location.
- **Broken Network Requests:** Lists failed requests and any HTTP `4xx`/`5xx` asset or API responses.

---

## 5. How to Check & Troubleshoot

| Issue | How to Check / Fix |
|---|---|
| **`/api/health` check** | Visit `http://localhost:3000/api/health` in your browser or run `curl http://localhost:3000/api/health`. It should return `{"ok":true,"stripeConfigured":true}`. |
| **`payment_method_types` error on Checkout** | Ensure you are using the latest `server.js` (which omits `payment_method_types` so Stripe uses your Dashboard's default payment methods). Restart `node server.js` after any edit. |
| **Server won't start (`EADDRINUSE`)** | Another process is already using port `3000`. Stop the old `node server.js` process or change `PORT` in `.env`. |
| **Stripe key error** | Verify `STRIPE_SECRET_KEY` in `.env` starts with `sk_test_` and has no extra spaces or quotes. |
| **Audit times out on target URL** | Confirm the target URL is publicly reachable over `http://` or `https://` and loads within 15 seconds. |
