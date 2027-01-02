import { apiClient } from '../utils/api';
import type { SalonSettings } from '../types';

export const settingsService = {
  async get(): Promise<SalonSettings> {
    const { data } = await apiClient.get<SalonSettings>('/api/settings');
    return data;
  },
  async update(payload: SalonSettings): Promise<SalonSettings> {
    const { data } = await apiClient.put<SalonSettings>('/api/settings', payload);
    return data;
  },
};
