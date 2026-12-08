import axios from 'axios';

const adminAxios = axios.create({
  baseURL: '/api/admin',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

adminAxios.interceptors.request.use((config) => {
  const token = localStorage.getItem('savoru_admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

adminAxios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('savoru_admin_token');
      localStorage.removeItem('savoru_admin_profile');
      const currentRoute = window.location.hash ? window.location.hash.slice(1) : window.location.pathname;
      if (currentRoute.startsWith('/admin') && !currentRoute.startsWith('/admin/login')) {
        window.location.hash = '#/admin/login?reason=session_expired';
      }
    }
    return Promise.reject(error);
  }
);

export const adminApi = {
  // Auth
  login: (credentials: { emailOrUsername: string; password: string }) =>
    adminAxios.post('/login', credentials),
  logout: () => adminAxios.post('/logout'),
  getMe: () => adminAxios.get('/me'),

  // Overview
  getOverview: () => adminAxios.get('/overview'),

  // Users & Registrations
  getUsers: (params?: { page?: number; limit?: number; query?: string; role?: string; status?: string; tier?: string }) =>
    adminAxios.get('/users', { params }),
  approveUser: (id: string) =>
    adminAxios.post(`/users/${id}/approve`),
  rejectUser: (id: string, reason?: string) =>
    adminAxios.post(`/users/${id}/reject`, { reason }),
  editUser: (id: string, data: { name?: string; username?: string; email?: string; country?: string; bio?: string; avatar?: string }) =>
    adminAxios.patch(`/users/${id}`, data),
  updateUserStatus: (id: string, status: 'approved' | 'active' | 'suspended' | 'deactivated' | 'rejected' | 'pending') =>
    adminAxios.patch(`/users/${id}/status`, { status }),
  updateUserRole: (id: string, role: 'super_admin' | 'admin' | 'user') =>
    adminAxios.patch(`/users/${id}/role`, { role }),
  issueResetCode: (id: string) =>
    adminAxios.post(`/users/${id}/reset-code`),
  updateUserSubscription: (id: string, data: { tier: 'free' | 'premium'; plan?: string; expiresAt?: string | null }) =>
    adminAxios.patch(`/users/${id}/subscription`, data),
  resetUserUsage: (id: string, features?: string[]) =>
    adminAxios.post(`/users/${id}/reset-usage`, { features }),
  adjustUserPoints: (id: string, delta: number, reason: string) =>
    adminAxios.post(`/users/${id}/points`, { delta, reason }),
  deleteUser: (id: string) =>
    adminAxios.delete(`/users/${id}`),

  // Subscriptions, Payments & Points
  getSubscriptionAnalytics: () =>
    adminAxios.get('/subscriptions/analytics'),
  refundPayment: (paymentId: string, reason?: string) =>
    adminAxios.post(`/payments/${paymentId}/refund`, { reason }),
  getPointsOverview: () =>
    adminAxios.get('/points/overview'),

  // Posts, Comments & Reports
  getPosts: (params?: { page?: number; limit?: number; query?: string; status?: string }) =>
    adminAxios.get('/posts', { params }),
  createPost: (data: any) =>
    adminAxios.post('/posts', data),
  editPost: (id: string, data: any) =>
    adminAxios.patch(`/posts/${id}`, data),
  updatePostStatus: (id: string, status: 'published' | 'flagged' | 'hidden') =>
    adminAxios.patch(`/posts/${id}/status`, { status }),
  deletePost: (id: string) =>
    adminAxios.delete(`/posts/${id}`),

  getComments: (params?: { query?: string }) =>
    adminAxios.get('/comments', { params }),
  deleteComment: (id: string) =>
    adminAxios.delete(`/comments/${id}`),

  getReports: (status = 'all') =>
    adminAxios.get('/reports', { params: { status } }),
  resolveReport: (id: string, data: { status: 'resolved' | 'dismissed'; action?: 'hide' | 'delete'; resolutionNote?: string }) =>
    adminAxios.patch(`/reports/${id}`, data),

  // CMS & Events & Food Kuji
  getCmsOverview: () => adminAxios.get('/cms/overview'),
  saveCategory: (data: any) => adminAxios.post('/cms/categories', data),
  deleteCategory: (id: string) => adminAxios.delete(`/cms/categories/${id}`),
  saveEvent: (data: any) => adminAxios.post('/cms/events', data),
  deleteEvent: (id: string) => adminAxios.delete(`/cms/events/${id}`),
  getEventRegistrations: (id: string) => adminAxios.get(`/cms/events/${id}/registrations`),
  saveQa: (data: any) => adminAxios.post('/cms/qa', data),
  deleteQa: (id: string) => adminAxios.delete(`/cms/qa/${id}`),
  saveAnnouncement: (data: any) => adminAxios.post('/cms/announcements', data),
  deleteAnnouncement: (id: string) => adminAxios.delete(`/cms/announcements/${id}`),

  getKujiPrizes: () =>
    adminAxios.get('/kuji'),
  updateKujiPrize: (id: string, updates: any) =>
    adminAxios.patch(`/kuji/${id}`, updates),

  // AI Management
  getAiConfig: () =>
    adminAxios.get('/ai/config'),
  updateAiConfig: (config: any) =>
    adminAxios.patch('/ai/config', config),
  getAiStatus: () =>
    adminAxios.get('/ai/status'),
  testAiRecovery: () =>
    adminAxios.post('/ai/test-recovery'),
  getAiLogs: (params?: { page?: number; limit?: number; status?: string }) =>
    adminAxios.get('/ai/logs', { params }),

  // Logs & Settings
  getAuditLogs: (params?: { page?: number; limit?: number; action?: string }) =>
    adminAxios.get('/logs/audit', { params }),
  getSettings: () =>
    adminAxios.get('/settings'),
  updateSettings: (settings: any) =>
    adminAxios.patch('/settings', settings),
};

export default adminApi;
