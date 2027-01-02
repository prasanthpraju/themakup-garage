import { apiClient } from '../utils/api';
import type { AuthStatus, AuthUser } from '../types';

export const authService = {
  async me(): Promise<AuthStatus> {
    const { data } = await apiClient.get<AuthStatus>('/api/auth/me');
    return data;
  },
  async login(payload: { username: string; password: string }): Promise<{ user: AuthUser }> {
    const { data } = await apiClient.post<{ user: AuthUser }>('/api/auth/login', payload);
    return data;
  },
  async setup(payload: {
    username: string;
    password: string;
    display_name?: string;
  }): Promise<{ user: AuthUser }> {
    const { data } = await apiClient.post<{ user: AuthUser }>('/api/auth/setup', payload);
    return data;
  },
  async logout(): Promise<void> {
    await apiClient.post('/api/auth/logout');
  },
};
