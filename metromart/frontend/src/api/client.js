const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const TOKEN_KEY = 'metromart_jwt_token';
const SESSION_KEY = 'metromart_guest_session_id';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getOrCreateSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id || id.length < 8) {
    const rand = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.random().toString(36).slice(2, 12)}`;
    id = `mm_${rand}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const sessionId = getOrCreateSessionId();

  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': sessionId,
    ...(options.headers || {}),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const formatUsd = (amount) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(Number(amount || 0));

export const api = {
  // Catalog
  getCategories: () => apiRequest('/api/categories'),
  getProducts: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== false) {
        qs.set(k, String(v));
      }
    });
    const query = qs.toString();
    return apiRequest(`/api/products${query ? `?${query}` : ''}`);
  },
  getProduct: (idOrSlug) => apiRequest(`/api/products/${encodeURIComponent(idOrSlug)}`),

  // Auth & Profile
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => apiRequest('/api/auth/me'),
  updateProfile: (payload) => apiRequest('/api/auth/me', { method: 'PUT', body: JSON.stringify(payload) }),
  getAddresses: () => apiRequest('/api/auth/addresses'),
  addAddress: (payload) => apiRequest('/api/auth/addresses', { method: 'POST', body: JSON.stringify(payload) }),
  updateAddress: (id, payload) => apiRequest(`/api/auth/addresses/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAddress: (id) => apiRequest(`/api/auth/addresses/${id}`, { method: 'DELETE' }),

  // Cart
  getCart: () => apiRequest('/api/cart'),
  addToCart: (productId, quantity = 1) =>
    apiRequest('/api/cart/items', { method: 'POST', body: JSON.stringify({ productId, quantity }) }),
  updateCartItem: (productId, quantity) =>
    apiRequest(`/api/cart/items/${productId}`, { method: 'PUT', body: JSON.stringify({ quantity }) }),
  removeCartItem: (productId) =>
    apiRequest(`/api/cart/items/${productId}`, { method: 'DELETE' }),
  clearCart: () => apiRequest('/api/cart', { method: 'DELETE' }),
  mergeCart: (sessionId) =>
    apiRequest('/api/cart/merge', { method: 'POST', body: JSON.stringify({ sessionId }) }),

  // Orders & Notifications
  createOrder: (payload, idempotencyKey) =>
    apiRequest('/api/orders', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify(payload),
    }),
  getOrders: () => apiRequest('/api/orders'),
  advanceOrderStatus: (orderId, status) =>
    apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(status ? { status } : {}),
    }),
  getNotifications: () => apiRequest('/api/notifications'),
};
