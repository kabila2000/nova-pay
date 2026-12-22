let scriptLoaded = false;
let flutterwaveCheckout = null;

export const loadFlutterwave = () => {
  if (flutterwaveCheckout) return Promise.resolve(flutterwaveCheckout);
  return new Promise((resolve, reject) => {
    const check = setInterval(() => {
      if (window.FlutterwaveCheckout) {
        clearInterval(check);
        flutterwaveCheckout = window.FlutterwaveCheckout;
        resolve(flutterwaveCheckout);
      }
    }, 50);
    if (scriptLoaded) return;
    scriptLoaded = true;
    const script = document.createElement('script');
    script.src = 'https://checkout.flutterwave.com/v3.js';
    script.onload = () => {};
    script.onerror = () => {
      clearInterval(check);
      reject(new Error('Failed to load Flutterwave checkout.'));
    };
    document.head.appendChild(script);
  });
};

export const openFlutterwaveCheckout = async ({
  publicKey,
  txRef,
  amount,
  currency,
  email,
  fullName,
  redirectUrl,
  onClose,
}) => {
  const FW = await loadFlutterwave();
  return new Promise((resolve, reject) => {
    FW({
      public_key: publicKey,
      tx_ref: txRef,
      amount,
      currency,
      payment_options: 'card, mobilemoney, banktransfer, ussd',
      redirect_url: redirectUrl,
      customer: {
        email,
        name: fullName,
      },
      customizations: {
        title: 'Nova Card Deposit',
        description: 'Add funds to your Nova digital card',
        logo: '',
      },
      callback: (response) => {
        resolve(response);
      },
      on_close: () => {
        onClose?.();
        reject(new Error('Payment was cancelled.'));
      },
    });
  });
};
