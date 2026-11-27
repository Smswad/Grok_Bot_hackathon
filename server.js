require('dotenv').config();

const express = require('express');
const path = require('path');
const Stripe = require('stripe');
const sleuthAgent = require('./services/sleuthAgent');

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';

const isStripeConfigured =
  Boolean(STRIPE_SECRET_KEY) &&
  !STRIPE_SECRET_KEY.includes('yourTestSecretKeyHere');

const stripe = isStripeConfigured ? new Stripe(STRIPE_SECRET_KEY) : null;

// In-memory audit report cache & in-flight deduplication keyed by Stripe sessionId
const auditCache = new Map();
const inFlightAudits = new Map();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

/**
 * Validate and normalize a user-supplied target URL.
 * @param {string} rawUrl
 * @returns {{ valid: boolean, url?: string, error?: string }}
 */
function validateTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Please provide a target URL.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Target URL cannot be empty.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, error: 'Only http:// and https:// URLs are supported.' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { valid: false, error: 'Please enter a valid public domain URL (e.g. https://example.com).' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, error: 'Invalid URL format. Example: https://example.com' };
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    stripeConfigured: isStripeConfigured,
  });
});

app.post('/api/create-checkout-session', async (req, res) => {
  if (!stripe) {
    return res.status(500).json({
      error:
        'Stripe is not configured yet. Add your Stripe Test Secret Key (sk_test_...) to .env and restart the server.',
    });
  }

  const validation = validateTargetUrl(req.body?.targetUrl);
  if (!validation.valid) {
    return res.status(400).json({ error: validation.error });
  }

  const targetUrl = validation.url;
  const requestOrigin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
  const checkoutBaseUrl = (process.env.BASE_URL || requestOrigin).replace(/\/+$/, '');

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: 'FunnelSleuth Checkout & Funnel Audit',
              description: `Automated headless audit for ${targetUrl}`,
            },
            unit_amount: 100, // $1.00 USD
          },
          quantity: 1,
        },
      ],
      metadata: {
        targetUrl,
      },
      success_url: `${checkoutBaseUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${checkoutBaseUrl}/?canceled=true`,
    });

    return res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('Error creating Stripe Checkout session:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to create Stripe Checkout session.',
    });
  }
});

app.get('/api/audit-status/:sessionId', async (req, res) => {
  const { sessionId } = req.params;

  if (!sessionId || !sessionId.startsWith('cs_')) {
    return res.status(400).json({ error: 'Invalid or missing Stripe Checkout session ID.' });
  }

  if (auditCache.has(sessionId)) {
    return res.json({
      status: 'completed',
      cached: true,
      report: auditCache.get(sessionId),
    });
  }

  if (!stripe) {
    return res.status(500).json({
      error: 'Stripe is not configured. Check STRIPE_SECRET_KEY in .env.',
    });
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== 'paid') {
      return res.status(202).json({
        status: 'unpaid',
        paymentStatus: session.payment_status,
        message: 'Payment has not completed yet.',
      });
    }

    const targetUrl = session.metadata?.targetUrl;
    if (!targetUrl) {
      return res.status(400).json({
        error: 'Checkout session is missing targetUrl metadata.',
      });
    }

    let auditPromise = inFlightAudits.get(sessionId);
    if (!auditPromise) {
      auditPromise = sleuthAgent.runAudit(targetUrl).then((report) => {
        auditCache.set(sessionId, report);
        return report;
      });
      inFlightAudits.set(sessionId, auditPromise);
    }

    try {
      const report = await auditPromise;
      return res.json({
        status: 'completed',
        cached: false,
        report,
      });
    } finally {
      inFlightAudits.delete(sessionId);
    }
  } catch (err) {
    console.error(`Error processing audit for session ${sessionId}:`, err);
    return res.status(500).json({
      error: err?.message || 'Failed to verify payment or run audit.',
    });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`FunnelSleuth server running at ${BASE_URL} (port ${PORT})`);
    if (!isStripeConfigured) {
      console.warn(
        '[Warning] STRIPE_SECRET_KEY is still a placeholder in .env. Update it before running live test checkouts.'
      );
    }
  });
}

module.exports = app;
