import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'voicenote_access_token';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

let onUnauthorizedHandler = null;
let onAccountDeactivatedHandler = null;

/**
 * Registers a callback (used by AuthContext in Stage 2) to handle expired sessions.
 */
export function setUnauthorizedHandler(handler) {
  onUnauthorizedHandler = handler;
}

/**
 * Registers a callback to terminate active sessions when an account is deactivated (403).
 */
export function setAccountDeactivatedHandler(handler) {
  onAccountDeactivatedHandler = handler;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const detail = error.response?.data?.detail;

    // Do not treat failed login attempts (/auth/login) as an expired session
    if (status === 401 && !requestUrl.includes('/auth/login')) {
      clearStoredToken();
      if (typeof onUnauthorizedHandler === 'function') {
        onUnauthorizedHandler();
      }
    } else if (
      status === 403 &&
      !requestUrl.includes('/auth/login') &&
      detail === 'Account is deactivated'
    ) {
      clearStoredToken();
      if (typeof onAccountDeactivatedHandler === 'function') {
        onAccountDeactivatedHandler();
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
