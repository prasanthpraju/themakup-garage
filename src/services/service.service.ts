import { apiClient } from '../utils/api';
import type { ServiceCategory, ServiceItem } from '../types';

export const serviceCatalogService = {
  async list(params?: {
    search?: string;
    category?: 'All' | ServiceCategory;
    status?: 'All' | 'active' | 'inactive';
  }): Promise<ServiceItem[]> {
    const { data } = await apiClient.get<ServiceItem[]>('/api/services', { params });
    return data;
  },
  async create(payload: {
    name: string;
    category: ServiceCategory;
    description?: string;
    price_paise: number;
    status?: 'active' | 'inactive';
  }): Promise<ServiceItem> {
    const { data } = await apiClient.post<ServiceItem>('/api/services', payload);
    return data;
  },
  async update(
    id: number,
    payload: {
      name: string;
      category: ServiceCategory;
      description?: string;
      price_paise: number;
      status: 'active' | 'inactive';
    },
  ): Promise<ServiceItem> {
    const { data } = await apiClient.put<ServiceItem>(`/api/services/${id}`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await apiClient.delete(`/api/services/${id}`);
  },
};
