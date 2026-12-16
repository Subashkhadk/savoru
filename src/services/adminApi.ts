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
  getDeletedUsers: (params?: { page?: number; limit?: number; query?: string }) =>
    adminAxios.get('/users/deleted', { params }),
  getDeletedUserDetails: (id: string) =>
    adminAxios.get(`/users/deleted/${id}/details`),
  restoreUser: (id: string) =>
    adminAxios.post(`/users/${id}/restore`),
  permanentlyDeleteUser: (id: string) =>
    adminAxios.delete(`/users/${id}/permanent`),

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
  getDeletedPosts: (params?: { page?: number; limit?: number; query?: string; scope?: string }) =>
    adminAxios.get('/posts/deleted', { params }),
  restorePost: (id: string) =>
    adminAxios.post(`/posts/${id}/restore`),
  permanentlyDeletePost: (id: string) =>
    adminAxios.delete(`/posts/${id}/permanent`),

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

  uploadMedia: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return adminAxios.post<{ file: any; url: string }>('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  getKujiPrizes: (params?: {
    query?: string;
    budgetTier?: string;
    category?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) => adminAxios.get('/kuji', { params }),
  createKujiPrize: (data: any) =>
    adminAxios.post('/kuji', data),
  updateKujiPrize: (id: string, updates: any) =>
    adminAxios.patch(`/kuji/${id}`, updates),
  deleteKujiPrize: (id: string) =>
    adminAxios.delete(`/kuji/${id}`),

  // Daily Food Quiz Management
  getQuizzes: (params?: {
    status?: string;
    source?: string;
    validationStatus?: string;
    category?: string;
    month?: string;
    from?: string;
    to?: string;
    q?: string;
  }) => adminAxios.get('/quizzes', { params }),
  getQuizById: (id: string) => adminAxios.get(`/quizzes/${id}`),
  createQuiz: (data: any) => adminAxios.post('/quizzes', data),
  updateQuiz: (id: string, data: any) => adminAxios.patch(`/quizzes/${id}`, data),
  publishQuizNow: (id: string) => adminAxios.post(`/quizzes/${id}/publish`),
  deleteQuiz: (id: string) => adminAxios.delete(`/quizzes/${id}`),
  checkQuizDuplicates: (prompts: string[], excludeQuizId?: string) =>
    adminAxios.post('/quizzes/check-duplicates', { prompts, excludeQuizId }),
  getQuizHistory: (params?: { from?: string; to?: string; category?: string; q?: string }) =>
    adminAxios.get('/quizzes/history', { params }),
  getQuizAnalytics: (params?: { date?: string; from?: string; to?: string }) =>
    adminAxios.get('/quizzes/analytics', { params }),

  // AI Daily Quiz Generator
  getAiQuizOverview: () => adminAxios.get('/quizzes/ai/overview'),
  updateAiQuizSettings: (data: {
    enabled?: boolean;
    autoPublish?: boolean;
    publishTimeJst?: string;
    timezone?: string;
    aheadDays?: number;
    fallbackReserveTarget?: number;
    selectedCategories?: string[];
    difficultyLevels?: string[];
  }) => adminAxios.patch('/quizzes/ai/settings', data),
  generateAiQuizNow: (data?: { targetDate?: string | null; saveAsFallbackReserve?: boolean }) =>
    adminAxios.post('/quizzes/ai/generate-now', data || {}),
  generateAiQuizBatch: (data: {
    days: number;
    startDate?: string;
    includeFallbackReserve?: boolean;
  }) => adminAxios.post('/quizzes/ai/generate-batch', data),
  triggerAiQuizSchedulerTick: () => adminAxios.post('/quizzes/ai/scheduler-tick'),
  regenerateQuizQuestion: (quizId: string, questionOrder: number) =>
    adminAxios.post(`/quizzes/${quizId}/questions/${questionOrder}/regenerate`),
  reviewAiQuiz: (
    quizId: string,
    data: { action: 'approve' | 'reject' | 'pause'; reason?: string; scheduledDate?: string | null }
  ) => adminAxios.post(`/quizzes/${quizId}/review`, data),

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
