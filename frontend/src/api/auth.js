import apiClient from './client';

/**
 * Registers a new user account.
 * Backend expects JSON: { name, email, password }
 */
export async function registerUser({ name, email, password }) {
  const response = await apiClient.post('/auth/register', {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    password,
  });
  return response.data;
}

/**
 * Authenticates a user using OAuth2PasswordRequestForm
 * (application/x-www-form-urlencoded with username + password).
 */
export async function loginUser({ email, password }) {
  const formBody = new URLSearchParams();
  formBody.append('username', email.trim().toLowerCase());
  formBody.append('password', password);

  const response = await apiClient.post('/auth/login', formBody, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
  return response.data;
}

/**
 * Validates the active JWT and returns the current user's profile.
 */
export async function fetchCurrentUser() {
  const response = await apiClient.get('/auth/me');
  return response.data;
}
