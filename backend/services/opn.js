const OPN_API_URL = process.env.OPN_API_URL || 'https://api.omise.co';

function requireOpnKey() {
  if (!process.env.OPN_SECRET_KEY) throw new Error('OPN_SECRET_KEY is not configured');
}

async function opnRequest(path, options = {}) {
  requireOpnKey();
  const response = await fetch(`${OPN_API_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Basic ${Buffer.from(`${process.env.OPN_SECRET_KEY}:`).toString('base64')}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `Opn API request failed (${response.status})`);
  return data;
}

async function createPromptPayCharge({ amount, orderId }) {
  return opnRequest('/charges', {
    method: 'POST',
    body: JSON.stringify({
      amount: Math.round(amount * 100),
      currency: 'thb',
      source: { type: 'promptpay' },
      metadata: { orderId: String(orderId) },
    }),
  });
}

async function retrieveCharge(chargeId) {
  return opnRequest(`/charges/${encodeURIComponent(chargeId)}`);
}

module.exports = { createPromptPayCharge, retrieveCharge };
