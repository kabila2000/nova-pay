export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

export async function getFlutterwaveConfig() {
  return api('/api/deposit/config');
}

export async function createDepositIntent({ amountCents }) {
  return api('/api/deposit/intent', {
    method: 'POST',
    body: { amountCents },
  });
}

export async function confirmDeposit({ txRef }) {
  return api('/api/deposit/confirm', {
    method: 'POST',
    body: { txRef },
  });
}
