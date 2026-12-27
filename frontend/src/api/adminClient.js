// ─── ADMIN API CLIENT ───────────────────────────────────────────────
// For the owner's pages at /admin. Every answer is real or an error.

import axios from 'axios';
import { getVisitorId } from '../lib/analytics.js';

const TOKEN_KEY = 'fiq_admin_token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
};
export const clearToken = () => setToken(null);

// Derive the API base robustly. VITE_API_URL may be unset (dev → '/api' via
// the Vite proxy) or a bare host in prod; normalise so it always ends in /api.
const RAW = import.meta.env.VITE_API_URL || '/api';
const API_BASE = RAW.endsWith('/api') ? RAW : `${RAW.replace(/\/+$/, '')}/api`;

const adminApi = axios.create({ baseURL: `${API_BASE}/admin`, timeout: 20000 });

adminApi.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers['X-Visitor'] = getVisitorId(); // so the server can leave the owner's own visits out
  config.params = { tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ...config.params };
  return config;
});

// An expired login falls back to the login page.
adminApi.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401 && getToken()) {
    clearToken();
    window.dispatchEvent(new Event('fiq-admin-logout'));
  }
  return Promise.reject(error);
});

/** Logs in, or throws the server's reason. */
export async function adminLogin(password) {
  setToken((await adminApi.post('/login', { password })).data.token);
}

/** What to tell the owner when a call failed. */
export const reasonOf = (error) => error.response?.data?.message || "The server didn't answer.";

export default adminApi;
