import axios, { type AxiosError, type AxiosRequestConfig } from 'axios';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const apiClient = axios.create({
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

function formatStatusError(status: number, serverMessage?: string): string {
  if (serverMessage && serverMessage.trim().length > 0) return serverMessage;
  switch (status) {
    case 401:
      return 'Your session has expired. Please sign in again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested record was not found.';
    case 422:
      return 'Please check the entered details and try again.';
    case 429:
      return 'Too many requests. Please wait a moment and try again.';
    default:
      return status >= 500
        ? 'Server error. Please try again shortly.'
        : `Request failed (${status}).`;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: string }>) => {
    const status = error.response?.status ?? 0;
    const serverMessage =
      typeof error.response?.data?.error === 'string' ? error.response.data.error : undefined;
    if (status === 0) {
      return Promise.reject(
        new ApiError('Unable to connect to the server. Please check your connection.', 0),
      );
    }
    return Promise.reject(new ApiError(formatStatusError(status, serverMessage), status));
  },
);

/**
 * Shared Axios request helper compatible with existing component calls.
 */
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase() as AxiosRequestConfig['method'];
  let data: unknown = undefined;
  if (typeof options.body === 'string') {
    try {
      data = JSON.parse(options.body);
    } catch {
      data = options.body;
    }
  } else if (options.body !== undefined) {
    data = options.body;
  }

  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  const response = await apiClient.request<T>({
    url: path,
    method,
    data,
    headers,
  });

  return response.data;
}
