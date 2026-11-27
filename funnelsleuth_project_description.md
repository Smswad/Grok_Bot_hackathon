# Project Description: FunnelSleuth

## 1. Project Overview & Objective
**FunnelSleuth** is an automated micro-agent that audits checkout and landing page conversion funnels for indie hackers, founders, and e-commerce stores. A user provides a target URL and completes a $1 payment via Stripe. Upon payment confirmation, the system triggers an autonomous browser agent that navigates the target site, locates the checkout/pricing call-to-action (CTA), simulates a user checkout flow, logs browser console errors, detects network failures, captures full-page/viewport screenshots, and returns an actionable **Funnel Health & Audit Report**.

* **Target Build Window:** 30 minutes
* **Primary Framework:** Node.js / Express backend with a lightweight HTML5 + Tailwind CSS frontend
* **Execution Environment:** Google Antigravity (utilizing the terminal runner, editor, and autonomous browser subagent)
* **Payment Engine:** Stripe Checkout (Test Mode)

---

## 2. Core Features & Capabilities

1. **Target Intake & Pre-validation:** Single-field URL intake form with basic syntax and accessibility validation.
2. **Stripe Test Mode Checkout:** Instant session creation via Stripe Hosted Checkout with dynamic success and cancellation callbacks.
3. **Automated Funnel Audit Agent:**
   * Navigates to the submitted target URL in headless mode via Puppeteer / Playwright (or Antigravity Browser subagent).
   * Identifies primary conversion triggers (buttons/links containing terms like "Buy", "Checkout", "Pricing", "Get Started", "Subscribe").
   * Listens for client-side JavaScript runtime exceptions and unhandled promise rejections.
   * Traps HTTP 4xx/5xx network errors and blocked third-party tracking/payment scripts.
   * Captures visual viewport screenshots of the landing page and the target destination page.
4. **Instant Audit Report:** Renders a clean post-payment dashboard detailing:
   * Funnel Reachability Score (Pass / Fail / Warning)
   * Console Error Log table
   * Broken asset/network request table
   * Visual verification snapshot

---

## 3. System Architecture & Tech Stack

```text
[ User Browser ]
       |
       v
[ Express Web Server (Node.js) ]
  ├── Static UI: /public (index.html, success.html, styles.css)
  ├── Stripe Integration: /create-checkout-session (Stripe SDK)
  ├── Webhook / Verification: /verify-session?session_id=...
  └── Audit Engine: /services/sleuthAgent.js (Puppeteer / Chromium)
```

* **Runtime:** Node.js (v18+)
* **Server Framework:** Express.js
* **CSS Framework:** Tailwind CSS (via CDN for zero-build setup speed)
* **Payments:** `stripe` NPM package (Stripe API 2023-10-16 or latest, utilizing Test Mode `pk_test_...` / `sk_test_...`)
* **Browser Automation:** `puppeteer` or `playwright`

---

## 4. File Structure

```text
funnel-sleuth/
├── Project_Description.md
├── package.json
├── .env.example
├── .env
├── server.js
├── services/
│   └── sleuthAgent.js
└── public/
    ├── index.html
    ├── success.html
    └── style.css
```

---

## 5. Key Endpoints & Modules

### 5.1. `POST /api/create-checkout-session`
* **Payload:** `{ targetUrl: string }`
* **Logic:** Validates `targetUrl`. Stores `targetUrl` in the Stripe Checkout Session `metadata`. Creates a Stripe Checkout Session with a $1.00 USD unit amount in Test Mode.
* **Returns:** `{ url: session.url }`

### 5.2. `GET /api/audit-status/:sessionId`
* **Logic:** Retrieves the Stripe Checkout Session by ID. Verifies that `payment_status === 'paid'`. Retrieves the `targetUrl` stored in `session.metadata.targetUrl`.
* **Execution:** If paid and not yet audited, invokes `sleuthAgent.runAudit(targetUrl)` and caches the output.
* **Returns:** `{ status: 'completed', report: { targetUrl, pageTitle, consoleErrors, networkFailures, screenshotBase64, timestamp } }`

### 5.3. `services/sleuthAgent.js`
* Launches a headless Chromium instance.
* Attaches listeners: `page.on('console')`, `page.on('pageerror')`, `page.on('requestfailed')`.
* Navigates to `targetUrl` with `waitUntil: 'networkidle2'`, timeout set to 15 seconds.
* Evaluates DOM for primary checkout/pricing links (`a[href*="checkout"]`, `button:contains("Buy")`, etc.).
* Captures a base64 screenshot.
* Closes browser cleanly and structures the output payload.

---

## 6. Environment Variables (`.env`)

```ini
PORT=3000
STRIPE_SECRET_KEY=sk_test_yourTestSecretKeyHere
STRIPE_PUBLISHABLE_KEY=pk_test_yourTestPublishableKeyHere
BASE_URL=http://localhost:3000
```

---

## 7. 30-Minute Implementation Roadmap

| Window | Focus Area | Deliverable |
|---|---|---|
| **00:00 - 05:00** | Environment Scaffolding | Initialize project (`npm init -y`), install dependencies (`express`, `stripe`, `dotenv`, `puppeteer`), set up `.env`. |
| **05:00 - 15:00** | Server & Stripe Flow | Implement `server.js` with session creation, success redirect, and test payment verification. |
| **15:00 - 22:00** | Sleuth Browser Agent | Implement `services/sleuthAgent.js` to inspect console logs, broken resources, and capture screenshots. |
| **22:00 - 27:00** | Frontend UI | Build responsive, modern Tailwind landing page (`index.html`) and real-time report viewer (`success.html`). |
| **27:00 - 30:00** | Verification & Demo Run | Run end-to-end audit test using Stripe Test Card `4242 4242 4242 4242`. |

---

## 8. Antigravity Agent Execution Instructions

To execute this project autonomously inside Antigravity:

1. **Scaffold & Dependency Resolution:**
   ```bash
   npm init -y
   npm install express stripe dotenv puppeteer
   ```
2. **Configuration Setup:**
   * Create `.env` using test keys from the Stripe Dashboard.
   * Set fallback handling in `sleuthAgent.js` so browser launch uses `--no-sandbox` and `--disable-setuid-sandbox` for container/VM compatibility.
3. **End-to-End Test Execution:**
   * Start server via terminal: `node server.js`.
   * Use Antigravity Browser to open `http://localhost:3000`.
   * Fill the input field with a live test landing page URL (e.g., `https://example.com`).
   * Complete the Stripe checkout form using test card details:
     * Card number: `4242 4242 4242 4242`
     * Expiry: Any future date (e.g., `12/28`)
     * CVC: `123`
     * Postal Code: `90210`
   * Confirm automatic redirect to `success.html` and verify rendering of the console error log, network status, and visual capture.