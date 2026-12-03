const axios = require('axios');
const supabase = require('../config/supabase');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEST_AMOUNT = 1;

function getDarajaBaseUrl() {
  return process.env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function getEatTimestamp() {
  // Format current time in EAT (UTC+3) as YYYYMMDDHHmmss
  const eatDate = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return eatDate.toISOString().replace(/[^0-9]/g, '').slice(0, 14);
}

function formatKenyanPhone(rawPhone) {
  let formatted = String(rawPhone || '').trim().replace(/\D/g, '');
  if (formatted.startsWith('0')) {
    formatted = `254${formatted.slice(1)}`;
  } else if (formatted.length === 9 && (formatted.startsWith('7') || formatted.startsWith('1'))) {
    formatted = `254${formatted}`;
  }
  return /^254[17]\d{8}$/.test(formatted) ? formatted : null;
}

const getDarajaToken = async () => {
  const auth = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
  ).toString('base64');

  const response = await axios.get(
    `${getDarajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return response.data.access_token;
};

// POST /api/payments/book
const initiateBookingPayment = async (req, res) => {
  let lockedPropId = null;
  let createdTxId = null;

  try {
    const { property_id, phone_number } = req.body || {};
    const formattedPhone = formatKenyanPhone(phone_number);

    if (!property_id) {
      return res.status(400).json({ error: 'property_id is required.' });
    }
    if (!formattedPhone) {
      return res.status(400).json({
        error: 'Enter a valid Kenyan M-Pesa number (e.g., 0712345678 or 254712345678).'
      });
    }

    // 1. Check if property is still available (Concurrency protection)
    const { data: property, error: propError } = await supabase
      .from('properties')
      .select('status, title')
      .eq('id', property_id)
      .single();

    if (propError || !property) {
      return res.status(404).json({ error: 'Property not found.' });
    }
    if (property.status !== 'available') {
      return res.status(409).json({ error: 'Property is already reserved or sold.' });
    }

    // 2. Lock property status to 'pending' immediately
    const { error: lockError } = await supabase
      .from('properties')
      .update({ status: 'pending' })
      .eq('id', property_id);

    if (lockError) throw lockError;
    lockedPropId = property_id;

    // 3. Create pending transaction with hardcoded test amount = 1
    const { data: transaction, error: txError } = await supabase
      .from('transactions')
      .insert([{
        property_id,
        buyer_id: req.user.id,
        amount: TEST_AMOUNT,
        payment_method: 'm-pesa',
        payment_status: 'pending'
      }])
      .select()
      .single();

    if (txError) throw txError;
    createdTxId = transaction.id;

    // 4. Trigger M-Pesa STK Push for KES 1
    const token = await getDarajaToken();
    const timestamp = getEatTimestamp();
    const shortcode = process.env.MPESA_SHORTCODE;
    const passkey = process.env.MPESA_PASSKEY;
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

    const baseCallback =
      process.env.MPESA_CALLBACK_URL ||
      'https://mpvv6zf4-5000.inc1.devtunnels.ms/api/webhooks/mpesa';
    const separator = baseCallback.includes('?') ? '&' : '?';
    const callbackUrl = `${baseCallback}${separator}tx_id=${encodeURIComponent(transaction.id)}&prop_id=${encodeURIComponent(property_id)}`;

    const stkPayload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: TEST_AMOUNT,
      PartyA: formattedPhone,
      PartyB: shortcode,
      PhoneNumber: formattedPhone,
      CallBackURL: callbackUrl,
      AccountReference: 'HomeStretchBooking',
      TransactionDesc: `Test booking for ${(property.title || 'Home').slice(0, 15)}`
    };

    const mpesaRes = await axios.post(
      `${getDarajaBaseUrl()}/mpesa/stkpush/v1/processrequest`,
      stkPayload,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    return res.status(200).json({
      message: 'STK Push sent to phone. Enter M-Pesa PIN to complete.',
      amount: TEST_AMOUNT,
      checkoutRequestID: mpesaRes.data.CheckoutRequestID,
      transactionId: transaction.id
    });
  } catch (err) {
    console.error('STK Push Error:', err.response?.data || err.message);

    // Roll back pending lock & transaction if STK push failed
    if (createdTxId) {
      await supabase
        .from('transactions')
        .update({ payment_status: 'failed' })
        .eq('id', createdTxId);
    }
    if (lockedPropId) {
      await supabase
        .from('properties')
        .update({ status: 'available' })
        .eq('id', lockedPropId);
    }

    return res.status(500).json({
      error: err.response?.data?.errorMessage || err.message || 'Failed to initiate M-Pesa payment.'
    });
  }
};

// POST /api/webhooks/mpesa (Called by Safaricom servers)
const mpesaWebhook = async (req, res) => {
  try {
    const { tx_id, prop_id } = req.query;
    const callbackData = req.body?.Body?.stkCallback;

    if (!callbackData) {
      return res.status(400).json({ error: 'Invalid callback payload' });
    }

    if (Number(callbackData.ResultCode) === 0) {
      const metadataItems = callbackData.CallbackMetadata?.Item || [];
      const receiptObj = metadataItems.find((item) => item.Name === 'MpesaReceiptNumber');
      const receiptNumber = receiptObj ? receiptObj.Value : 'N/A';

      if (tx_id) {
        await supabase
          .from('transactions')
          .update({
            payment_status: 'completed',
            receipt_number: receiptNumber
          })
          .eq('id', tx_id);
      }

      if (prop_id) {
        await supabase
          .from('properties')
          .update({ status: 'sold' })
          .eq('id', prop_id);
      }

      console.log(`Payment confirmed! Receipt: ${receiptNumber}`);
    } else {
      if (tx_id) {
        await supabase
          .from('transactions')
          .update({ payment_status: 'failed' })
          .eq('id', tx_id);
      }

      if (prop_id) {
        await supabase
          .from('properties')
          .update({ status: 'available' })
          .eq('id', prop_id);
      }

      console.log(`Payment failed/cancelled for Tx: ${tx_id}`);
    }

    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (err) {
    console.error('Webhook Processing Error:', err.message);
    return res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
};

// GET /api/payments/status/:transactionId
const getPaymentStatus = async (req, res) => {
  try {
    const buyerId = req.user?.id;
    const lookupId = String(req.params.id || req.params.transactionId || req.params.checkoutRequestId || '').trim();

    if (!buyerId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!lookupId) {
      return res.status(400).json({ error: 'Payment lookup ID is required.' });
    }

    let query = supabase
      .from('transactions')
      .select('id, payment_status, receipt_number')
      .eq('buyer_id', buyerId);

    query = UUID_RE.test(lookupId)
      ? query.eq('id', lookupId)
      : query.eq('checkout_request_id', lookupId);

    const { data, error } = await query.maybeSingle();

    if (error) {
      console.error('getPaymentStatus DB error:', error.message);
      return res.status(500).json({ error: 'Failed to check payment status.' });
    }

    if (!data) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }

    return res.status(200).json({
      status: data.payment_status,
      payment_status: data.payment_status,
      mpesa_receipt: data.receipt_number || null
    });
  } catch (err) {
    console.error('getPaymentStatus error:', err.message);
    return res.status(500).json({ error: 'Failed to check payment status.' });
  }
};

module.exports = {
  initiateBookingPayment,
  mpesaWebhook,
  getPaymentStatus
};