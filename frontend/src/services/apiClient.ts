import { customFetch } from '../utils/offlineFetch';

const getApiBaseUrl = () => {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    return `http://${host}:3001/api/v1`;
  }
  return 'http://localhost:3001/api/v1';
};

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: { code: string; message: string };
  offline?: boolean;
}

const request = async <T>(method: string, endpoint: string, body?: any): Promise<ApiResponse<T>> => {
  const token = typeof window !== 'undefined'
    ? (localStorage.getItem('access_token') || sessionStorage.getItem('access_token'))
    : null;
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = `${getApiBaseUrl()}${endpoint}`;
  
  try {
    const res = await customFetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    
    // Attempt to parse JSON response
    let json: ApiResponse<T>;
    try {
      json = await res.json();
    } catch {
      if (!res.ok) throw new Error(res.statusText);
      return { success: true } as ApiResponse<T>;
    }

    if (!res.ok && !json.offline) {
      throw new Error(json.error?.message || json.message || 'API request failed');
    }
    
    return json;
  } catch (err: any) {
    console.error(`API Error [${method} ${endpoint}]:`, err);
    throw err;
  }
};

export const api = {
  // Users
  users: {
    getAll: () => request<any[]>('GET', '/users'),
    getById: (id: string) => request('GET', `/users/${id}`),
    create: (data: any) => request('POST', '/users', data),
    update: (id: string, data: any) => request('PUT', `/users/${id}`, data),
    deactivate: (id: string) => request('DELETE', `/users/${id}`),
    activate: (id: string) => request('POST', `/users/${id}/activate`),
  },
  
  // Staff
  staff: {
    getAll: () => request<any[]>('GET', '/staff'),
    getById: (id: string) => request('GET', `/staff/${id}`),
    create: (data: any) => request('POST', '/staff', data),
    update: (id: string, data: any) => request('PUT', `/staff/${id}`, data),
    getQualifications: (id: string) => request('GET', `/staff/${id}/qualifications`),
    addQualification: (id: string, data: any) => request('POST', `/staff/${id}/qualifications`, data),
    removeQualification: (id: string, qId: string) => request('DELETE', `/staff/${id}/qualifications/${qId}`),
  },

  // Shifts
  shifts: {
    getAll: () => request<any[]>('GET', '/shifts'),
    getById: (id: string) => request('GET', `/shifts/${id}`),
    create: (data: any) => request('POST', '/shifts', data),
    update: (id: string, data: any) => request('PUT', `/shifts/${id}`, data),
    delete: (id: string) => request('DELETE', `/shifts/${id}`),
    assignStaff: (data: any) => request('POST', '/staff-shifts', data),
    getStaffShifts: () => request('GET', '/staff-shifts'),
    getCalendar: () => request('GET', '/staff-shifts/calendar'),
  },

  // Leave
  leave: {
    getAll: () => request<any[]>('GET', '/leave'),
    submit: (data: any) => request('POST', '/leave', data),
    update: (id: string, data: any) => request('PUT', `/leave/${id}`, data),
    approve: (id: string) => request('POST', `/leave/${id}/approve`),
    reject: (id: string) => request('POST', `/leave/${id}/reject`),
  },

  // Assignments
  assignments: {
    getAll: () => request<any[]>('GET', '/assignments'),
    getById: (id: string) => request('GET', `/assignments/${id}`),
    create: (data: any) => request('POST', '/assignments', data),
    update: (id: string, data: any) => request('PUT', `/assignments/${id}`, data),
    accept: (id: string) => request('POST', `/assignments/${id}/accept`),
    reject: (id: string) => request('POST', `/assignments/${id}/reject`),
    complete: (id: string) => request('POST', `/assignments/${id}/complete`),
    reassign: (id: string, data: any) => request('POST', `/assignments/${id}/reassign`, data),
  },

  // Modalities
  emergencies: {
    getAll: () => request<any[]>('GET', '/emergencies'),
    getById: (id: string) => request('GET', `/emergencies/${id}`),
    create: (data: any) => request('POST', '/emergencies', data),
    update: (id: string, data: any) => request('PUT', `/emergencies/${id}`, data),
    close: (id: string) => request('POST', `/emergencies/${id}/close`),
    cancel: (id: string) => request('POST', `/emergencies/${id}/cancel`),
  },
  theatre: {
    getAll: () => request<any[]>('GET', '/theatre'),
    getById: (id: string) => request('GET', `/theatre/${id}`),
    create: (data: any) => request('POST', '/theatre', data),
    update: (id: string, data: any) => request('PUT', `/theatre/${id}`, data),
    cancel: (id: string) => request('POST', `/theatre/${id}/cancel`),
  },
  carm: {
    getAll: () => request<any[]>('GET', '/c-arm'),
    getById: (id: string) => request('GET', `/c-arm/${id}`),
    create: (data: any) => request('POST', '/c-arm', data),
    update: (id: string, data: any) => request('PUT', `/c-arm/${id}`, data),
    cancel: (id: string) => request('POST', `/c-arm/${id}/cancel`),
  },

  // Notifications & Devices
  notifications: {
    getAll: () => request<any[]>('GET', '/notifications'),
    getUnread: () => request<any[]>('GET', '/notifications/unread'),
    getById: (id: string) => request('GET', `/notifications/${id}`),
    acknowledge: (id: string) => request('POST', `/notifications/${id}/acknowledge`),
    markRead: (id: string) => request('POST', `/notifications/${id}/mark-read`),
  },
  devices: {
    register: (data: any) => request('POST', '/devices/register', data),
    remove: (id: string) => request('DELETE', `/devices/${id}`),
  },

  // Dashboards & Analytics
  dashboard: {
    getExecutive: () => request('GET', '/dashboard/executive'),
    getSupervisor: () => request('GET', '/dashboard/supervisor'),
    getWorkforce: () => request('GET', '/dashboard/workforce'),
    getEmergency: () => request('GET', '/dashboard/emergency'),
    getTheatre: () => request('GET', '/dashboard/theatre'),
    getCarm: () => request('GET', '/dashboard/c-arm'),
    getSystemHealth: () => request('GET', '/dashboard/system-health'),
  },

  // System & Config
  health: () => request('GET', '/health'),
  healthDetailed: () => request('GET', '/health/detailed'),
  config: {
    get: () => request('GET', '/config'),
    update: (data: any) => request('PUT', '/config', data),
  },
  integrations: {
    getRisStatus: () => request('GET', '/integrations/ris/status'),
    connectRis: () => request('POST', '/integrations/ris/connect'),
    disconnectRis: () => request('POST', '/integrations/ris/disconnect'),
    enableRis: () => request('POST', '/integrations/ris/enable'),
    disableRis: () => request('POST', '/integrations/ris/disable'),
  },
};
