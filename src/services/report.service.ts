import { apiClient } from '../utils/api';
import type { DashboardData, ReportsData } from '../types';

export const reportService = {
  async dashboard(): Promise<DashboardData> {
    const { data } = await apiClient.get<DashboardData>('/api/dashboard');
    return data;
  },
  async reports(params?: { from?: string; to?: string }): Promise<ReportsData> {
    const { data } = await apiClient.get<ReportsData>('/api/reports', { params });
    return data;
  },
};
