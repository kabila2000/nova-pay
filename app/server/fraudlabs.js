const FRAUDLABSPRO_API_URL = 'https://api.fraudlabspro.com/v2/order/screen';

export async function screenOrder(params) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      body.append(k, String(v));
    }
  }

  const res = await fetch(FRAUDLABSPRO_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`FraudLabs Pro API error: ${res.status}`);
  }

  return res.json();
}
