import { apiRequest } from './apiClient.js';

// Preserve existing imports used by other modules.
export { ApiError } from './apiClient.js';

export const authApi = {
  async register({ fullName, email, password, confirmPassword }) {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: { fullName, email, password, confirmPassword },
    });

    return data.user;
  },

  async login({ email, password, code }) {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password, ...(code ? { code } : {}) },
    });

    return data.user;
  },

  async getCurrentUser() {
    const data = await apiRequest('/auth/me');
    return data.user;
  },

  async logout() {
    await apiRequest('/auth/logout', { method: 'POST' });
  },
};
