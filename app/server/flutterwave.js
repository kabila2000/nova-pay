const FLUTTERWAVE_BASE_URL = 'https://api.flutterwave.com/v3';

export async function flutterwaveRequest(path, { method = 'GET', body } = {}) {
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('Flutterwave is not configured on the server.');
  }

  const res = await fetch(`${FLUTTERWAVE_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.status !== 'success') {
    throw new Error(data.message || `Flutterwave API error: ${res.status}`);
  }
  return data;
}

export async function initializePayment({ amount, currency, email, fullName, txRef, redirectUrl }) {
  const res = await flutterwaveRequest('/payments', {
    method: 'POST',
    body: {
      tx_ref: txRef,
      amount,
      currency,
      redirect_url: redirectUrl,
      customer: {
        email,
        name: fullName,
      },
      payment_options: 'card, mobilemoney, banktransfer, ussd',
      customizations: {
        title: 'Nova Card Deposit',
        description: 'Add funds to your Nova digital card',
        logo: 'https://nova.example.com/logo.png',
      },
    },
  });

  return res.data;
}

export async function verifyTransaction(txRef) {
  const res = await flutterwaveRequest(`/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`);
  return res.data;
}

export const FLUTTERWAVE_PUBLIC_KEY = process.env.FLUTTERWAVE_PUBLIC_KEY;
