// api.js - fetch helper for the Buyer and Developer dashboards.
// The Express server serves the frontend and the API from the same address, so API_BASE is relative.
// Needs supabaseClient.js to be loaded first (it defines the global `supabaseClient`).

const API_BASE = '/api';
const USE_MOCK = false; // true = sample data, handy for working on the pages without the server

async function getToken() {
  const client = window.supabaseClient || globalThis.supabaseClient;
  if (!client?.auth) return null;
  const { data } = await client.auth.getSession();
  return data?.session?.access_token || null;
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  if (res.status === 401) {
    window.location.href = 'login.html';
    throw new Error('Please log in again.');
  }

  const data = await res.json().catch(() => ({}));
  // The backend replies { error: "..." }; some routes may use { message: "..." }
  if (!res.ok) throw new Error(data.error || data.message || `Request failed (${res.status})`);
  return data;
}

// ---------- Mock data (same shapes the real routes return) ----------
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const mock = {
  purchases: [{
    property_id: 'p1', property_title: '3BR Maisonette', location: 'Athi River', price: 8500000,
    image_url: '', completion_percentage: 72, property_status: 'pending',
    payment_status: 'completed', amount_paid: 250000, receipt_number: 'SAB12CD34E', booked_at: '2026-11-12T09:30:00Z',
    customizations: [{ category: 'Flooring', name: 'Porcelain tiles', price_adjustment: 120000 }],
  }],
  requests: [{
    property_id: 'p1', property_title: '3BR Maisonette', location: 'Athi River', buyer_name: 'James Wilson',
    choices: [{ category: 'Flooring', name: 'Porcelain tiles', price_adjustment: 120000 }, { category: 'Wall paint', name: 'Bone white (matte)', price_adjustment: 0 }],
  }],
  listings: [
    { id: 'p1', title: '3BR Maisonette', location: 'Athi River', property_type: 'maisonette', price: 8500000,
      completion_percentage: 72, status: 'available', image_url: '', description: '' },
    { id: 'p2', title: '2BR Apartment', location: 'Syokimau', property_type: 'apartment', price: 5200000,
      completion_percentage: 90, status: 'sold', image_url: '', description: '' },
  ],
};

export const api = {
  // Buyer dashboard
  getMyPurchases: async () => USE_MOCK ? (await wait(), structuredClone(mock.purchases))
    : (await request('/purchases/me')).purchases,

  // Developer dashboard
  getClientSelections: async () => USE_MOCK ? (await wait(), structuredClone(mock.requests))
  : ((await request('/customizations/received')).requests || []),
  getMyListings: async () => USE_MOCK ? (await wait(), structuredClone(mock.listings))
    : (await request('/properties/mine')).properties,
  createListing: async (listing) => USE_MOCK ? (await wait(), { ...listing, id: `p${Date.now()}`, status: 'available' })
    : (await request('/properties', { method: 'POST', body: listing })).property,
  updateListing: async (id, changes) => USE_MOCK ? (await wait(), { id, ...changes })
    : (await request(`/properties/${id}`, { method: 'PUT', body: changes })).property,
  deleteListing: async (id) => USE_MOCK ? (await wait(), { ok: true })
    : request(`/properties/${id}`, { method: 'DELETE' }),
};