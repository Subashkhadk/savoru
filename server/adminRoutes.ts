import { Router, Response } from 'express';
import crypto from 'crypto';
import {
  db,
  User,
  UserRole,
  UserStatus,
  MediaAttachment,
  verifyPassword,
  isUserApprovedStatus,
  isUserDeleted,
  isPostDeleted,
  isValidTimeZone,
} from './store';
import {
  generateToken,
  requireAdmin,
  isAdminRole,
  AuthenticatedRequest,
  ADMIN_SESSION_COOKIE,
} from './auth';
import { PRICING_PLANS } from './pricing';
import { emitSocialEvent } from './realtime';
import {
  mediaUploadMiddleware,
  saveUploadedMedia,
  ALLOWED_IMAGE_MIME,
} from './mediaStorage';
import { getAdminAiDiagnostics, classifyGeminiFailure, sanitizeAdminDiagnosticText } from './aiDiagnostics';
import { probeGeminiHealth, resolveActiveModel } from './aiService';
import {
  listAdminQuizzes,
  getAdminQuizById,
  createAdminQuiz,
  updateAdminQuiz,
  publishAdminQuizNow,
  deleteAdminQuiz,
  getAdminQuizHistory,
  getAdminQuizAnalytics,
  findDuplicateQuestions,
  reconcileDailyQuizSchedule,
  QuizServiceError,
} from './quizService';
import {
  getAiQuizGeneratorOverview,
  updateAiQuizSettings,
  generateSingleAiQuiz,
  generateAiQuizBatch,
  regenerateSingleQuizQuestion,
  reviewAiQuiz,
} from './aiQuizGenerator';

const router = Router();

function normalizeAdminPostMediaList(
  rawMedia: unknown,
  postId: string,
  existingMedia?: MediaAttachment[]
): MediaAttachment[] {
  if (!Array.isArray(rawMedia)) return [];
  const existingCreatedAtById = new Map<string, string>();
  if (Array.isArray(existingMedia)) {
    for (const em of existingMedia) {
      if (em?.id && em?.createdAt) {
        existingCreatedAtById.set(em.id, em.createdAt);
      }
    }
  }
  const nowIso = new Date().toISOString();
  const seenIds = new Set<string>();
  const normalized: MediaAttachment[] = [];

  for (let i = 0; i < rawMedia.length; i++) {
    const m: any = rawMedia[i];
    if (!m || typeof m.url !== 'string' || !m.url.trim()) continue;
    let itemId =
      typeof m.id === 'string' && m.id.trim()
        ? m.id.trim()
        : `pm-${postId}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    if (seenIds.has(itemId)) {
      itemId = `${itemId}-${i}`;
    }
    seenIds.add(itemId);

    const mediaType: 'image' | 'video' = m.mediaType === 'video' ? 'video' : 'image';
    const caption =
      typeof m.caption === 'string' ? m.caption.trim().slice(0, 500) : '';
    const createdAt =
      (typeof m.createdAt === 'string' && m.createdAt.trim()) ||
      existingCreatedAtById.get(itemId) ||
      nowIso;

    normalized.push({
      id: itemId,
      postId,
      url: m.url.trim(),
      mediaType,
      caption,
      displayOrder: normalized.length,
      createdAt,
      ...(typeof m.mimeType === 'string' && m.mimeType ? { mimeType: m.mimeType } : {}),
      ...(typeof m.thumbnailUrl === 'string' && m.thumbnailUrl ? { thumbnailUrl: m.thumbnailUrl } : {}),
      ...(typeof m.size === 'number' && Number.isFinite(m.size) ? { size: m.size } : {}),
      ...(typeof m.name === 'string' && m.name ? { name: m.name } : {}),
    });
  }

  return normalized;
}

// Sliding-window rate limiter for POST /api/admin/login
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_ATTEMPTS = 8;
const adminLoginAttempts = new Map<string, number[]>();

function isRateLimited(key: string): { limited: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - ADMIN_LOGIN_WINDOW_MS;
  const recent = (adminLoginAttempts.get(key) || []).filter((ts) => ts > cutoff);
  adminLoginAttempts.set(key, recent);
  if (recent.length >= ADMIN_LOGIN_MAX_ATTEMPTS) {
    const oldest = recent[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + ADMIN_LOGIN_WINDOW_MS - now) / 1000));
    return { limited: true, retryAfterSec };
  }
  return { limited: false, retryAfterSec: 0 };
}

function recordFailedAttempt(key: string) {
  const now = Date.now();
  const cutoff = now - ADMIN_LOGIN_WINDOW_MS;
  const recent = (adminLoginAttempts.get(key) || []).filter((ts) => ts > cutoff);
  recent.push(now);
  adminLoginAttempts.set(key, recent);
}

function sanitizeUser(user: User) {
  const { passwordHash, salt, hash, resetCodeHash, resetCodeExpiresAt, ...safe } = user as any;
  const subStatus = db.getUserSubscriptionStatus(user.id);
  const followStats = db.getFollowStats(user.id);
  const allUserPosts = db.getPosts().filter((p) => p.author.id === user.id);
  const postsCount = allUserPosts.filter((p) => !isPostDeleted(p)).length;
  const deletedPostsCount = allUserPosts.filter((p) => isPostDeleted(p)).length;
  return {
    ...safe,
    subscription: subStatus.subscription,
    usage: subStatus.usage,
    isPremium: subStatus.isPremium,
    remainingUses: subStatus.remainingUses,
    rewardPoints: subStatus.rewardPoints,
    reservedPoints: subStatus.reservedPoints,
    availablePoints: subStatus.availablePoints,
    followersCount: followStats.followersCount,
    followingCount: followStats.followingCount,
    postsCount,
    totalAllPostsCount: allUserPosts.length,
    deletedPostsCount,
  };
}

// ==========================================
// 1. ADMIN AUTHENTICATION (Super Admin & Admin)
// ==========================================
router.post('/login', async (req, res) => {
  try {
    const { emailOrUsername, password } = req.body;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = `${clientIp}::${String(emailOrUsername || '').toLowerCase().trim()}`;

    const ipRate = isRateLimited(clientIp);
    const keyRate = isRateLimited(rateKey);
    if (ipRate.limited || keyRate.limited) {
      const retry = Math.max(ipRate.retryAfterSec, keyRate.retryAfterSec);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({
        error: `Too many failed administrative login attempts. Try again in ${Math.ceil(retry / 60)} minutes.`,
      });
    }

    if (!emailOrUsername || !password) {
      return res.status(400).json({ error: 'Email/username and password are required.' });
    }

    const user = await db.findOrFetchUserByEmailOrUsername(emailOrUsername);
    if (!user) {
      recordFailedAttempt(clientIp);
      recordFailedAttempt(rateKey);
      return res.status(401).json({ error: 'Invalid administrative credentials.' });
    }

    const isMatch = verifyPassword(password, user.passwordHash, user.salt);
    if (!isMatch) {
      recordFailedAttempt(clientIp);
      recordFailedAttempt(rateKey);
      return res.status(401).json({ error: 'Invalid administrative credentials.' });
    }

    if (!isAdminRole(user.role)) {
      recordFailedAttempt(clientIp);
      recordFailedAttempt(rateKey);
      db.addAuditLog({
        adminId: user.id,
        adminUsername: user.username,
        action: 'ADMIN_LOGIN_DENIED_NON_ADMIN',
        targetType: 'auth',
        details: `Non-admin user "${user.username}" attempted login to admin portal.`,
        ipAddress: clientIp,
      });
      await db.flush();

      return res.status(403).json({
        error: 'Access denied. Your account does not possess administrator credentials.',
      });
    }

    if (isUserDeleted(user) || !isUserApprovedStatus(user.status)) {
      return res.status(403).json({ error: `Administrator account is currently ${user.status}.` });
    }

    adminLoginAttempts.delete(rateKey);
    adminLoginAttempts.delete(clientIp);

    db.updateUser(user.id, { lastLoginAt: new Date().toISOString() });
    const token = generateToken(user);

    db.addAuditLog({
      adminId: user.id,
      adminUsername: user.username,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetType: 'auth',
      details: `${user.role === 'super_admin' ? 'Super Admin' : 'Administrator'} logged into management console.`,
      ipAddress: clientIp,
    });
    await db.flush();

    res.cookie(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/admin',
      maxAge: 24 * 60 * 60 * 1000,
    });

    return res.json({
      token,
      admin: sanitizeUser(user),
    });
  } catch (error: any) {
    console.error('Admin Login Error:', error);
    return res.status(500).json({ error: 'Internal administrative login error.' });
  }
});

router.post('/logout', (_req, res: Response) => {
  res.clearCookie(ADMIN_SESSION_COOKIE, { path: '/api/admin' });
  return res.json({ ok: true });
});

router.get('/me', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ admin: sanitizeUser(req.user!) });
});

// ==========================================
// 2. OVERVIEW & COMPLETE PLATFORM TELEMETRY
// ==========================================
router.get('/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const users = db.getActiveUsers();
  const posts = db.getActivePosts();
  const aiLogs = db.getAiLogs();
  const kuji = db.getKujiPrizes();
  const settings = db.getSettings();
  const rich = db.getRichAnalyticsSummary();
  const subAnalytics = db.getSubscriptionAnalytics();

  const totalUsers = users.length;
  const activeUsers = users.filter((u) => isUserApprovedStatus(u.status)).length;
  const suspendedUsers = users.filter((u) => u.status === 'suspended').length;
  const adminUsers = users.filter((u) => isAdminRole(u.role)).length;

  const totalPosts = posts.length;
  const publishedPosts = posts.filter((p) => p.status === 'published').length;
  const flaggedPosts = posts.filter((p) => p.status === 'flagged').length;

  const totalAiRequests = aiLogs.length;
  const failedAiRequests = aiLogs.filter((l) => l.status === 'error').length;
  const successAiRequests = totalAiRequests - failedAiRequests;
  const errorRatePercent = totalAiRequests > 0 ? ((failedAiRequests / totalAiRequests) * 100).toFixed(1) : '0.0';

  const totalTokens = aiLogs.reduce((acc, l) => acc + (l.tokensUsed || 0), 0);
  const totalCostUsd = aiLogs.reduce((acc, l) => acc + (l.estimatedCostUsd || 0), 0);
  const avgLatencyMs =
    totalAiRequests > 0
      ? Math.round(aiLogs.reduce((acc, l) => acc + (l.latencyMs || 0), 0) / totalAiRequests)
      : 0;

  const days: { date: string; aiRequests: number; newUsers: number; newPosts: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];

    days.push({
      date: d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
      aiRequests: aiLogs.filter((l) => l.timestamp.startsWith(dateStr)).length,
      newUsers: users.filter((u) => u.createdAt.startsWith(dateStr)).length,
      newPosts: posts.filter((p) => p.createdAt.startsWith(dateStr)).length,
    });
  }

  return res.json({
    metrics: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      adminUsers,
      pendingRegistrations: rich.pendingRegistrations,
      deactivatedUsers: rich.deactivatedUsers,
      deletedUsers: rich.deletedUsers,
      deletedPosts: rich.deletedPosts,
      totalPosts,
      publishedPosts,
      flaggedPosts,
      photoCount: rich.photoCount,
      videoCount: rich.videoCount,
      totalMediaItems: rich.totalMediaItems,
      totalLikes: rich.totalLikes,
      totalComments: rich.totalComments,
      openReports: rich.openReports,
      premiumSubscribers: subAnalytics.premiumCount,
      monthlyPremiumUsers: rich.monthlyPremiumUsers,
      yearlyPremiumUsers: rich.yearlyPremiumUsers,
      lifetimePremiumUsers: rich.lifetimePremiumUsers,
      totalPointsEarned: rich.totalPointsEarned,
      totalPointsRedeemed: rich.totalPointsRedeemed,
      totalPointsBalance: rich.totalPointsBalance,
      totalPaymentTransactions: rich.totalPaymentTransactions,
      totalRevenueJpy: rich.totalRevenueJpy,
      totalAiRequests,
      successAiRequests,
      failedAiRequests,
      errorRatePercent,
      totalTokens,
      totalCostUsd: Number(totalCostUsd.toFixed(4)),
      avgLatencyMs,
      totalKujiPrizes: kuji.length,
      maintenanceMode: settings.maintenanceMode,
    },
    subscriptionAnalytics: subAnalytics,
    chartData: days,
    pendingUsers: users.filter((u) => u.status === 'pending').slice(0, 8).map(sanitizeUser),
    recentAiLogs: aiLogs.slice(0, 5),
    recentAuditLogs: db.getAuditLogs().slice(0, 6),
  });
});

// ==========================================
// 3. USER REGISTRATION APPROVAL & MANAGEMENT
// ==========================================
router.get('/users', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit as string) || 15));
  const query = ((req.query.query as string) || '').toLowerCase().trim();
  const roleFilter = ((req.query.role as string) || 'all').toLowerCase();
  const statusFilter = ((req.query.status as string) || 'all').toLowerCase();
  const tierFilter = ((req.query.tier as string) || 'all').toLowerCase();

  let list = db.getActiveUsers();

  if (query) {
    list = list.filter(
      (u) =>
        (u.name && u.name.toLowerCase().includes(query)) ||
        u.username.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        (u.bio && u.bio.toLowerCase().includes(query)) ||
        (u.country && u.country.toLowerCase().includes(query))
    );
  }

  if (roleFilter !== 'all') {
    list = list.filter((u) => u.role === roleFilter);
  }

  if (statusFilter !== 'all') {
    list = list.filter((u) => u.status === statusFilter);
  }

  if (tierFilter !== 'all') {
    list = list.filter((u) => {
      const s = db.getUserSubscriptionStatus(u.id);
      return tierFilter === 'premium' ? s.isPremium : !s.isPremium;
    });
  }

  const total = list.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const startIndex = (page - 1) * limit;
  const paginatedUsers = list.slice(startIndex, startIndex + limit).map(sanitizeUser);

  return res.json({
    users: paginatedUsers,
    pendingCount: db.getActiveUsers().filter((u) => u.status === 'pending').length,
    deletedCount: db.getDeletedUsers().length,
    pagination: {
      total,
      page,
      limit,
      totalPages,
    },
  });
});

// Deleted Accounts Trash Listing
router.get('/users/deleted', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit as string) || 15));
  const query = ((req.query.query as string) || '').toLowerCase().trim();

  let list = db.getDeletedUsers();
  if (query) {
    list = list.filter(
      (u) =>
        u.id.toLowerCase().includes(query) ||
        (u.name && u.name.toLowerCase().includes(query)) ||
        u.username.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query)
    );
  }

  const total = list.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const startIndex = (page - 1) * limit;
  const paginated = list.slice(startIndex, startIndex + limit).map((u) => {
    const base = sanitizeUser(u);
    const allUserPosts = db.getPosts().filter((p) => p.author.id === u.id);
    return {
      ...base,
      accountCascadePostsCount: allUserPosts.filter((p) => p.deletedScope === 'account').length,
      individuallyDeletedPostsCount: allUserPosts.filter((p) => p.deletedScope === 'post').length,
    };
  });

  return res.json({
    users: paginated,
    pagination: { total, page, limit, totalPages },
  });
});

// Deleted Account Details + All Deleted User Posts
router.get('/users/deleted/:id/details', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const user = db.getUserById(id);
  if (!user || !isUserDeleted(user)) {
    return res.status(404).json({ error: 'Deleted user account not found.' });
  }

  const posts = db
    .getPosts()
    .filter((p) => p.author.id === id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => db.enrichPost(p, req.user!.id));

  return res.json({
    user: sanitizeUser(user),
    posts,
  });
});

// Restore Soft-Deleted Account
router.post('/users/:id/restore', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target || !isUserDeleted(target)) {
    return res.status(404).json({ error: 'Deleted user account not found.' });
  }

  const result = db.restoreUser(id, { id: req.user!.id, username: req.user!.username });
  if (!result) {
    return res.status(404).json({ error: 'Failed to restore account.' });
  }

  await db.flush();
  emitSocialEvent('cms:updated', { section: 'user_restored', userId: id });
  return res.json({
    success: true,
    user: sanitizeUser(result.user),
    restoredPostsCount: result.restoredPostsCount,
    keptDeletedPostsCount: result.keptDeletedPostsCount,
    message: `Restored @${result.user.username} and ${result.restoredPostsCount} posts.`,
  });
});

// Permanently Delete Soft-Deleted Account (Irreversible)
router.delete('/users/:id/permanent', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.id === req.user!.id) {
    return res.status(400).json({ error: 'Safeguard: You cannot permanently delete your own account.' });
  }
  if (target.role === 'super_admin' && req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can permanently delete a Super Admin account.' });
  }

  const result = db.permanentlyDeleteUser(id, { id: req.user!.id, username: req.user!.username });
  if (!result) {
    return res.status(404).json({ error: 'User not found.' });
  }

  await db.flush();
  return res.json({
    success: true,
    permanentlyDeleted: true,
    username: result.username,
    deletedPostsCount: result.deletedPostsCount,
    message: `Permanently deleted @${result.username} and ${result.deletedPostsCount} posts.`,
  });
});

// Approve / reactivate user account
router.post('/users/:id/approve', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const updated = db.updateUser(id, {
    status: 'approved',
    isApproved: true,
    approvedBy: req.user!.username,
    approvedAt: new Date().toISOString(),
    rejectionReason: undefined,
  });

  db.addNotification({
    userId: id,
    type: 'admin',
    message: 'Your SAVORU account is approved and active.',
  });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'USER_REGISTRATION_APPROVED',
    targetType: 'user',
    targetId: id,
    details: `Approved account for @${target.username} (${target.email}).`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('user:status_updated', { userId: id, status: 'approved' }, { userIds: [id] });
  return res.json({ user: sanitizeUser(updated!) });
});

// Reject pending registration
router.post('/users/:id/reject', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (target.id === req.user!.id) {
    return res.status(400).json({ error: 'Cannot reject your own account.' });
  }

  const updated = db.updateUser(id, {
    status: 'rejected',
    rejectionReason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Registration declined by administrator.',
  });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'USER_REGISTRATION_REJECTED',
    targetType: 'user',
    targetId: id,
    details: `Rejected registration for @${target.username}. Reason: ${updated?.rejectionReason}`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('user:status_updated', { userId: id, status: 'rejected' }, { userIds: [id] });
  return res.json({ user: sanitizeUser(updated!) });
});

// Edit User Profile Details
router.patch('/users/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const { name, username, email, country, bio, avatar } = req.body;
  const updates: Partial<User> = {};

  if (typeof name === 'string' && name.trim()) updates.name = name.trim();
  if (typeof country === 'string') updates.country = country.trim();
  if (typeof bio === 'string') updates.bio = bio.trim();
  if (typeof avatar === 'string' && avatar.trim()) updates.avatar = avatar.trim();

  if (typeof username === 'string' && username.trim()) {
    const cleanUsername = username.trim().toLowerCase();
    const conflict = db.getUsers().find((u) => u.id !== id && u.username.toLowerCase() === cleanUsername);
    if (conflict) return res.status(409).json({ error: 'Username is already taken by another account.' });
    updates.username = cleanUsername;
  }

  if (typeof email === 'string' && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    const conflict = db.getUsers().find((u) => u.id !== id && u.email.toLowerCase() === cleanEmail);
    if (conflict) return res.status(409).json({ error: 'Email is already associated with another account.' });
    updates.email = cleanEmail;
  }

  const updated = db.updateUser(id, updates);

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'USER_PROFILE_UPDATED',
    targetType: 'user',
    targetId: id,
    details: `Updated user details for @${updated!.username}.`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  return res.json({ user: sanitizeUser(updated!) });
});

// Update User Status (Pending / Active / Suspended / Deactivated / Rejected)
router.patch('/users/:id/status', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;

  const validStatuses: UserStatus[] = ['approved', 'active', 'suspended', 'deactivated', 'rejected', 'pending'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid user status specified.' });
  }

  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.id === req.user!.id) {
    return res.status(400).json({ error: 'Administrative safeguard: You cannot change status of your own account.' });
  }

  if (target.role === 'super_admin' && req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can modify another Super Admin account.' });
  }

  const updated = db.updateUser(id, {
    status,
    isApproved: isUserApprovedStatus(status),
    ...(isUserApprovedStatus(status) && !target.approvedAt
      ? { approvedBy: req.user!.username, approvedAt: new Date().toISOString() }
      : {}),
  });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: `USER_STATUS_${status.toUpperCase()}`,
    targetType: 'user',
    targetId: id,
    details: `Changed status of @${target.username} (${target.email}) to "${status}".`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('user:status_updated', { userId: id, status }, { userIds: [id] });
  return res.json({ user: sanitizeUser(updated!) });
});

// Update User Role (super_admin | admin | user)
router.patch('/users/:id/role', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { role } = req.body;

  const validRoles: UserRole[] = ['super_admin', 'admin', 'user'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: 'Role must be "super_admin", "admin", or "user".' });
  }

  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if ((role === 'super_admin' || target.role === 'super_admin') && req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can assign or revoke Super Admin role.' });
  }

  if (target.id === req.user!.id && role !== req.user!.role) {
    return res.status(400).json({ error: 'Administrative safeguard: You cannot demote your own account.' });
  }

  if (target.role === 'super_admin' && role !== 'super_admin') {
    const superCount = db.getUsers().filter((u) => u.role === 'super_admin' && isUserApprovedStatus(u.status)).length;
    if (superCount <= 1) {
      return res.status(400).json({ error: 'Safeguard: Cannot demote the last remaining active Super Admin.' });
    }
  }

  const updated = db.updateUser(id, { role });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'USER_ROLE_UPDATED',
    targetType: 'user',
    targetId: id,
    details: `Updated role of @${target.username} to "${role}".`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('user:status_updated', { userId: id, role }, { userIds: [id] });
  return res.json({ user: sanitizeUser(updated!) });
});

// Issue 6-digit account recovery reset code for user
router.post('/users/:id/reset-code', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.updateUser(id, {
    resetCodeHash: codeHash,
    resetCodeExpiresAt: expiresAt,
  });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'USER_RECOVERY_CODE_ISSUED',
    targetType: 'user',
    targetId: id,
    details: `Generated 30-minute password recovery code for @${target.username}.`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  return res.json({
    code,
    expiresAt,
    username: target.username,
    email: target.email,
  });
});

// Soft-delete User (moves account & active posts to Deleted Accounts / Deleted Posts trash)
router.delete('/users/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.id === req.user!.id) {
    return res.status(400).json({ error: 'Safeguard: You cannot delete your own account.' });
  }

  if (target.role === 'super_admin' && req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only a Super Admin can delete a Super Admin account.' });
  }

  const hiddenPostIds = db
    .getPosts()
    .filter((p) => p.author.id === id && !isPostDeleted(p))
    .map((p) => p.id);

  const result = db.softDeleteUser(id, { id: req.user!.id, username: req.user!.username });
  if (!result) {
    return res.status(404).json({ error: 'User not found.' });
  }

  await db.flush();
  for (const pid of hiddenPostIds) {
    emitSocialEvent('post:deleted', { postId: pid });
  }

  return res.json({
    success: true,
    softDeleted: true,
    affectedPostsCount: result.affectedPostsCount,
    message: `Account @${target.username} moved to Deleted Accounts (${result.affectedPostsCount} posts hidden).`,
  });
});

// Admin Grant or Revoke Premium Subscription
router.patch('/users/:id/subscription', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { tier, plan, expiresAt } = req.body;

  if (tier !== 'free' && tier !== 'premium') {
    return res.status(400).json({ error: 'Tier must be "free" or "premium".' });
  }

  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const isActive = tier === 'premium';
  let resolvedExpiresAt: string | null = expiresAt || null;
  if (isActive && !resolvedExpiresAt && (plan === 'monthly' || plan === 'yearly')) {
    const d = new Date();
    if (plan === 'yearly') d.setFullYear(d.getFullYear() + 1);
    else d.setMonth(d.getMonth() + 1);
    resolvedExpiresAt = d.toISOString();
  }

  const updatedUser = db.setUserSubscription(
    id,
    {
      tier,
      plan: isActive ? plan || 'monthly' : null,
      status: isActive ? 'active' : 'none',
      isActive,
      expiresAt: isActive ? resolvedExpiresAt : null,
      updatedAt: new Date().toISOString(),
    },
    req.user!.id
  );

  await db.flush();
  return res.json({
    user: sanitizeUser(updatedUser!),
    status: db.getUserSubscriptionStatus(id),
  });
});

// Admin Reset Feature Usage Counters
router.post('/users/:id/reset-usage', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { features } = req.body;

  const target = db.getUserById(id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const validFeatures = ['kuji', 'ai', 'planner', 'post'] as const;
  const selected = Array.isArray(features)
    ? (features.filter((f) => validFeatures.includes(f)) as ('kuji' | 'ai' | 'planner' | 'post')[])
    : (['kuji', 'ai', 'planner', 'post'] as ('kuji' | 'ai' | 'planner' | 'post')[]);

  const updatedUser = db.resetUserUsage(id, selected, req.user!.id);

  await db.flush();
  return res.json({
    user: sanitizeUser(updatedUser!),
    status: db.getUserSubscriptionStatus(id),
  });
});

// Manual Point Adjustment
router.post('/users/:id/points', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { delta, reason } = req.body;
    const numericDelta = Number(delta);
    if (!Number.isFinite(numericDelta) || numericDelta === 0) {
      return res.status(400).json({ error: 'Point adjustment delta must be a non-zero integer.' });
    }
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return res.status(400).json({ error: 'Adjustment reason is required for audit compliance.' });
    }

    const result = db.adjustUserPoints(id, numericDelta, reason.trim(), req.user!);
    db.addNotification({
      userId: id,
      type: 'points',
      message: `Your reward points balance was updated (${result.transaction.amount >= 0 ? '+' : ''}${result.transaction.amount} pts). Reason: ${reason.trim()}`,
    });
    await db.flush();
    emitSocialEvent('points:updated', { userId: id, rewardPoints: result.user.rewardPoints }, { userIds: [id] });

    return res.json({
      user: sanitizeUser(result.user),
      transaction: result.transaction,
    });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Failed to adjust user points.' });
  }
});

// ==========================================
// 4. PREMIUM, PAYMENTS & POINTS OVERVIEW
// ==========================================
router.get('/subscriptions/analytics', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const analytics = db.getSubscriptionAnalytics();
  const rich = db.getRichAnalyticsSummary();
  const payments = db.getPayments().slice(0, 100);

  return res.json({
    analytics: {
      ...analytics,
      monthlyPremiumUsers: rich.monthlyPremiumUsers,
      yearlyPremiumUsers: rich.yearlyPremiumUsers,
      lifetimePremiumUsers: rich.lifetimePremiumUsers,
      totalRevenueJpy: rich.totalRevenueJpy,
    },
    pricingPlans: PRICING_PLANS,
    recentPayments: payments,
  });
});

router.post('/payments/:id/refund', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const refunded = db.refundPayment(id, reason || 'Admin refund', req.user!);
    await db.flush();
    return res.json({ payment: refunded });
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'Refund failed.' });
  }
});

router.get('/points/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const rich = db.getRichAnalyticsSummary();
  const transactions = db.getPointTransactions().slice(0, 100);
  const suspiciousActivity = db.getSuspiciousPointActivity();
  const topHolders = [...db.getUsers()]
    .sort((a, b) => (b.rewardPoints || 0) - (a.rewardPoints || 0))
    .slice(0, 15)
    .map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      rewardPoints: u.rewardPoints || 0,
      reservedPoints: u.reservedPoints || 0,
      availablePoints: db.getAvailablePoints(u.id),
    }));

  return res.json({
    summary: {
      totalPointsEarned: rich.totalPointsEarned,
      totalPointsRedeemed: rich.totalPointsRedeemed,
      totalPointsBalance: rich.totalPointsBalance,
      conversionRate: '1 Point = ¥1 (100 Points = ¥100)',
    },
    transactions,
    suspiciousActivity,
    topHolders,
  });
});

// ==========================================
// 5. AI MANAGEMENT & TELEMETRY
// ==========================================
router.get('/ai/config', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const settings = db.getSettings();
  const activeModel = resolveActiveModel(settings.defaultModel);
  return res.json({
    config: {
      defaultModel: activeModel,
      temperature: settings.temperature,
      maxOutputTokens: settings.maxOutputTokens,
      systemPrompt: settings.systemPrompt,
      dailyAiLimitPerUser: settings.dailyAiLimitPerUser,
    },
    hasApiKey: !!process.env.GEMINI_API_KEY,
    diagnostics: getAdminAiDiagnostics(activeModel),
  });
});

router.get('/ai/status', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const settings = db.getSettings();
  const activeModel = resolveActiveModel(settings.defaultModel);
  return res.json({
    diagnostics: getAdminAiDiagnostics(activeModel),
  });
});

router.post('/ai/test-recovery', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const settings = db.getSettings();
  const activeModel = resolveActiveModel(settings.defaultModel);
  const probe = await probeGeminiHealth({ configuredModel: activeModel });

  db.addAiLog({
    userId: req.user?.id,
    promptSnippet: '[ADMIN_HEALTH_PROBE] Verify Gemini connectivity',
    model: activeModel,
    status: probe.ok ? 'success' : 'error',
    latencyMs: probe.latencyMs,
    tokensUsed: probe.ok ? 4 : 0,
    estimatedCostUsd: 0,
    ...(probe.ok ? {} : { errorMessage: `${probe.diagnostics.lastErrorCategory}: ${probe.diagnostics.lastErrorSummary}` }),
  });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'AI_RECOVERY_PROBE',
    targetType: 'ai_config',
    details: probe.ok
      ? `Gemini live health check succeeded (${probe.latencyMs}ms)`
      : `Gemini live health check failed (${probe.diagnostics.lastErrorCategory})`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  return res.json({
    ok: probe.ok,
    latencyMs: probe.latencyMs,
    diagnostics: probe.diagnostics,
  });
});

router.patch('/ai/config', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { defaultModel, temperature, maxOutputTokens, systemPrompt, dailyAiLimitPerUser } = req.body;

  const updates: any = {};
  if (defaultModel) updates.defaultModel = defaultModel;
  if (typeof temperature === 'number') updates.temperature = Math.max(0, Math.min(1, temperature));
  if (typeof maxOutputTokens === 'number') updates.maxOutputTokens = Math.max(100, Math.min(4000, maxOutputTokens));
  if (typeof systemPrompt === 'string') updates.systemPrompt = systemPrompt;
  if (typeof dailyAiLimitPerUser === 'number') updates.dailyAiLimitPerUser = Math.max(1, dailyAiLimitPerUser);

  const updated = db.updateSettings(updates);

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'AI_CONFIG_UPDATED',
    targetType: 'ai_config',
    details: `Updated AI configuration: Model=${updated.defaultModel}, Temp=${updated.temperature}, Limit=${updated.dailyAiLimitPerUser}`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  return res.json({ config: updated });
});

router.get('/ai/logs', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(50, parseInt(req.query.limit as string) || 15));
  const status = ((req.query.status as string) || 'all').toLowerCase();

  let logs = db.getAiLogs();
  if (status !== 'all') {
    logs = logs.filter((l) => l.status === status);
  }

  const total = logs.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const paginated = logs.slice((page - 1) * limit, page * limit);

  return res.json({
    logs: paginated,
    pagination: { total, page, limit, totalPages },
  });
});

// ==========================================
// 6. POSTS, COMMENTS & REPORTS MODERATION
// ==========================================
router.get('/posts', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(50, parseInt(req.query.limit as string) || 12));
  const query = ((req.query.query as string) || '').toLowerCase().trim();
  const status = ((req.query.status as string) || 'all').toLowerCase();
  const category = ((req.query.category as string) || 'all').toLowerCase();

  let posts = db.getActivePosts();

  if (query) {
    posts = posts.filter(
      (p) =>
        p.dish.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.location.toLowerCase().includes(query) ||
        p.author.username.toLowerCase().includes(query) ||
        (p.hashtags || []).some((h) => h.toLowerCase().includes(query))
    );
  }

  if (status !== 'all') {
    posts = posts.filter((p) => p.status === status);
  }

  if (category !== 'all') {
    posts = posts.filter((p) => p.category.toLowerCase() === category);
  }

  const total = posts.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const paginated = posts.slice((page - 1) * limit, page * limit).map((p) => db.enrichPost(p, req.user!.id));

  return res.json({
    posts: paginated,
    deletedCount: db.getDeletedPosts().length,
    pagination: { total, page, limit, totalPages },
  });
});

// Deleted Posts Trash Queue
router.get('/posts/deleted', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(50, parseInt(req.query.limit as string) || 12));
  const query = ((req.query.query as string) || '').toLowerCase().trim();
  const scope = ((req.query.scope as string) || 'all').toLowerCase();

  let posts = db.getDeletedPosts();
  if (scope === 'post' || scope === 'account') {
    posts = posts.filter((p) => (p.deletedScope || 'post') === scope);
  }
  if (query) {
    posts = posts.filter(
      (p) =>
        p.id.toLowerCase().includes(query) ||
        p.dish.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.location.toLowerCase().includes(query) ||
        p.author.username.toLowerCase().includes(query) ||
        p.author.id.toLowerCase().includes(query)
    );
  }

  const total = posts.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const paginated = posts.slice((page - 1) * limit, page * limit).map((p) => {
    const authorUser = db.getUserById(p.author.id);
    return {
      ...db.enrichPost(p, req.user!.id),
      authorIsDeleted: isUserDeleted(authorUser),
    };
  });

  return res.json({
    posts: paginated,
    pagination: { total, page, limit, totalPages },
  });
});

router.post('/posts', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { dish, description, location, category, image, videoUrl, media, hashtags, isFeatured, isSponsored } = req.body;

  if (!dish || typeof dish !== 'string' || !dish.trim()) {
    return res.status(400).json({ error: 'Dish name is required.' });
  }

  const parsedTags = Array.isArray(hashtags)
    ? hashtags.map((t: string) => String(t).replace(/^#/, '').trim()).filter(Boolean)
    : [];

  const postId = `post-${Date.now()}`;
  const normalizedMedia = normalizeAdminPostMediaList(media, postId);
  const coverImg =
    (typeof image === 'string' && image.trim()) ||
    normalizedMedia.find((m) => m.mediaType === 'image')?.url ||
    (videoUrl || normalizedMedia.some((m) => m.mediaType === 'video')
      ? ''
      : 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=800');

  const resolvedMedia: MediaAttachment[] =
    normalizedMedia.length > 0
      ? normalizedMedia
      : [
          {
            id: `pm-${postId}-0`,
            postId,
            url: videoUrl || coverImg,
            mediaType: videoUrl ? 'video' : 'image',
            caption: '',
            displayOrder: 0,
            createdAt: new Date().toISOString(),
          },
        ];

  const newPost = {
    id: postId,
    author: {
      id: req.user!.id,
      name: req.user!.name || req.user!.username,
      username: req.user!.username,
      avatar: req.user!.avatar,
    },
    dish: dish.trim(),
    image: coverImg,
    videoUrl: videoUrl || resolvedMedia.find((m) => m.mediaType === 'video')?.url,
    media: resolvedMedia,
    hashtags: parsedTags,
    description: typeof description === 'string' ? description.trim() : '',
    location: location || 'Global Culinary Discovery',
    likes: 0,
    category: category || 'Traditional',
    status: 'published' as const,
    isFeatured: Boolean(isFeatured),
    isSponsored: Boolean(isSponsored),
    createdAt: new Date().toISOString(),
  };

  db.addPost(newPost);
  const enriched = db.enrichPost(newPost, req.user!.id);

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'POST_CREATED_ADMIN',
    targetType: 'post',
    targetId: newPost.id,
    details: `Curated dish post created: "${dish}".`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('post:created', { post: enriched });
  return res.status(201).json({ post: enriched });
});

// Admin edit post fields (caption/dish/category/featured/sponsored/media)
router.patch('/posts/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { dish, description, location, category, status, hashtags, isFeatured, isSponsored, media } = req.body;

  const existing = db.getPostById(id);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });

  const updates: any = { updatedAt: new Date().toISOString() };
  if (typeof dish === 'string' && dish.trim()) updates.dish = dish.trim();
  if (typeof description === 'string') updates.description = description.trim();
  if (typeof location === 'string' && location.trim()) updates.location = location.trim();
  if (typeof category === 'string' && category.trim()) updates.category = category.trim();
  if (status === 'published' || status === 'flagged' || status === 'hidden') updates.status = status;
  if (typeof isFeatured === 'boolean') updates.isFeatured = isFeatured;
  if (typeof isSponsored === 'boolean') updates.isSponsored = isSponsored;
  if (Array.isArray(hashtags)) {
    updates.hashtags = hashtags.map((t: string) => String(t).replace(/^#/, '').trim()).filter(Boolean);
  }

  let removedMediaUrls: string[] = [];
  if (Array.isArray(media)) {
    const normalized = normalizeAdminPostMediaList(media, id, existing.media);
    if (normalized.length === 0) {
      return res.status(400).json({ error: 'A post must keep at least one photo or video.' });
    }
    const prevUrls = new Set<string>((existing.media || []).map((m) => m.url).filter(Boolean));
    const nextUrlSet = new Set(normalized.map((m) => m.url));
    removedMediaUrls = Array.from(prevUrls).filter((u) => !nextUrlSet.has(u));

    updates.media = normalized;
    updates.image =
      normalized.find((m) => m.mediaType === 'image')?.url ||
      normalized[0]?.thumbnailUrl ||
      existing.image;
    updates.videoUrl = normalized.find((m) => m.mediaType === 'video')?.url;
  }

  const updated = db.updatePost(id, updates);
  if (!updated) return res.status(404).json({ error: 'Post not found.' });

  if (removedMediaUrls.length > 0) {
    db.cleanupUnusedMediaUrls(removedMediaUrls, id);
  }

  const enriched = db.enrichPost(updated, req.user!.id);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'POST_EDITED_ADMIN',
    targetType: 'post',
    targetId: id,
    details: `Edited post "${updated.dish}" (featured=${updated.isFeatured}, sponsored=${updated.isSponsored}, status=${updated.status}).`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('post:updated', { post: enriched });
  return res.json({ post: enriched });
});

router.patch('/posts/:id/status', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;

  if (status !== 'published' && status !== 'flagged' && status !== 'hidden') {
    return res.status(400).json({ error: 'Invalid post status.' });
  }

  const updated = db.updatePost(id, { status });
  if (!updated) return res.status(404).json({ error: 'Post not found.' });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'POST_MODERATED',
    targetType: 'post',
    targetId: id,
    details: `Post "${updated.dish}" marked as "${status}".`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  if (status === 'hidden') {
    emitSocialEvent('post:deleted', { postId: id });
  } else {
    emitSocialEvent('post:updated', { post: db.enrichPost(updated, req.user!.id) });
  }

  return res.json({ post: db.enrichPost(updated, req.user!.id) });
});

// Soft-delete post (moves post to Deleted Posts trash, preserving media & metadata)
router.delete('/posts/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const post = db.getPostById(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const softDeleted = db.softDeletePost(
    id,
    { id: req.user!.id, username: req.user!.username },
    'post'
  );
  if (!softDeleted) return res.status(404).json({ error: 'Post not found.' });

  await db.flush();
  emitSocialEvent('post:deleted', { postId: id });
  return res.json({
    success: true,
    softDeleted: true,
    postId: id,
    message: `Post "${post.dish}" moved to Deleted Posts.`,
  });
});

// Restore soft-deleted post
router.post('/posts/:id/restore', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const result = db.restorePost(id, { id: req.user!.id, username: req.user!.username });
  if (result.error) {
    const code = result.code === 'AUTHOR_DELETED' ? 409 : 404;
    return res.status(code).json({ error: result.error, code: result.code });
  }

  const restored = result.restored!;
  const enriched = db.enrichPost(restored, req.user!.id);
  await db.flush();
  if (db.isPostPubliclyVisible(restored)) {
    emitSocialEvent('post:created', { post: enriched });
  }
  return res.json({
    success: true,
    post: enriched,
    message: `Post "${restored.dish}" restored.`,
  });
});

// Permanently delete post (irreversible, destroys DB record & unused local media)
router.delete('/posts/:id/permanent', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.getPostById(id);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });

  const ok = db.permanentlyDeletePost(id, { id: req.user!.id, username: req.user!.username });
  if (!ok) return res.status(404).json({ error: 'Post not found.' });

  await db.flush();
  emitSocialEvent('post:deleted', { postId: id });
  return res.json({
    success: true,
    permanentlyDeleted: true,
    postId: id,
    message: `Post "${existing.dish}" permanently deleted.`,
  });
});

// Comments Moderation
router.get('/comments', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const query = ((req.query.query as string) || '').toLowerCase().trim();
  let comments = db.getAllComments();

  if (query) {
    comments = comments.filter(
      (c) => c.text.toLowerCase().includes(query) || c.username.toLowerCase().includes(query)
    );
  }

  const enriched = comments.slice(0, 100).map((c) => {
    const post = db.getPostById(c.postId);
    return {
      ...c,
      postDish: post?.dish || 'Deleted Post',
    };
  });

  return res.json({ comments: enriched });
});

router.delete('/comments/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const comment = db.getCommentById(id);
  if (!comment) return res.status(404).json({ error: 'Comment not found.' });

  db.deleteComment(id);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'COMMENT_DELETED_ADMIN',
    targetType: 'comment',
    targetId: id,
    details: `Removed comment by @${comment.username}: "${comment.text.slice(0, 60)}".`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('comment:deleted', { postId: comment.postId, commentId: id });
  return res.json({ success: true });
});

// Reports Queue
router.get('/reports', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const status = (req.query.status as string) || 'all';
  const reports = db.getReports(status).map((r) => {
    let targetPreview = '';
    if (r.targetType === 'post') {
      const p = db.getPostById(r.targetId);
      targetPreview = p ? `${p.dish} (@${p.author.username})` : 'Removed Post';
    } else if (r.targetType === 'comment') {
      const c = db.getCommentById(r.targetId);
      targetPreview = c ? `"${c.text.slice(0, 50)}" (@${c.username})` : 'Removed Comment';
    } else {
      const u = db.getUserById(r.targetId);
      targetPreview = u ? `@${u.username}` : 'Removed User';
    }
    return { ...r, targetPreview };
  });

  return res.json({ reports });
});

router.patch('/reports/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status, resolutionNote, action } = req.body;

  if (status !== 'resolved' && status !== 'dismissed') {
    return res.status(400).json({ error: 'Status must be "resolved" or "dismissed".' });
  }

  const report = db.resolveReport(id, {
    status,
    resolvedBy: req.user!.username,
    resolutionNote,
  });
  if (!report) return res.status(404).json({ error: 'Report not found.' });

  if (status === 'resolved' && action) {
    if (report.targetType === 'post' && action === 'hide') {
      db.updatePost(report.targetId, { status: 'hidden' });
      emitSocialEvent('post:deleted', { postId: report.targetId });
    } else if (report.targetType === 'post' && action === 'delete') {
      db.softDeletePost(report.targetId, { id: req.user!.id, username: req.user!.username }, 'post');
      emitSocialEvent('post:deleted', { postId: report.targetId });
    } else if (report.targetType === 'comment' && action === 'delete') {
      const c = db.getCommentById(report.targetId);
      db.deleteComment(report.targetId);
      if (c) emitSocialEvent('comment:deleted', { postId: c.postId, commentId: c.id });
    }
  } else if (status === 'dismissed' && report.targetType === 'post') {
    const p = db.getPostById(report.targetId);
    if (p && p.status === 'flagged') {
      db.updatePost(p.id, { status: 'published' });
      emitSocialEvent('post:updated', { post: db.enrichPost(p, req.user!.id) });
    }
  }

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: `REPORT_${status.toUpperCase()}`,
    targetType: 'report',
    targetId: id,
    details: `Report ${id} (${report.targetType}) marked ${status}. Action: ${action || 'none'}`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  return res.json({ report });
});

// ==========================================
// 7. CMS: CATEGORIES, EVENTS, Q&A, ANNOUNCEMENTS & KUJI
// ==========================================
router.get('/cms/overview', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    categories: db.getCategories(),
    events: db.getEvents().map((e) => ({
      ...e,
      registrationsCount: db.getEventRegistrations(e.id).length,
    })),
    qaItems: db.getQaItems(),
    announcements: db.getAnnouncements(),
  });
});

router.post('/cms/categories', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const cat = db.upsertCategory(req.body);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'CMS_CATEGORY_SAVED',
    targetType: 'content',
    targetId: cat.id,
    details: `Saved category "${cat.name}"`,
  });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'categories' });
  return res.status(201).json({ category: cat });
});

router.delete('/cms/categories/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deleteCategory(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Category not found.' });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'categories' });
  return res.json({ success: true });
});

router.post('/cms/events', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const evt = db.upsertEvent(req.body);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'CMS_EVENT_SAVED',
    targetType: 'content',
    targetId: evt.id,
    details: `Saved event "${evt.title}"`,
  });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'events' });
  return res.status(201).json({ event: evt });
});

router.delete('/cms/events/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deleteEvent(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Event not found.' });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'events' });
  return res.json({ success: true });
});

router.get('/cms/events/:id/registrations', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  return res.json({ registrations: db.getEventRegistrations(req.params.id) });
});

router.post('/cms/qa', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const qa = db.upsertQaItem(req.body);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'CMS_QA_SAVED',
    targetType: 'content',
    targetId: qa.id,
    details: `Saved Q&A "${qa.question.slice(0, 40)}"`,
  });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'qa' });
  return res.status(201).json({ qa });
});

router.delete('/cms/qa/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deleteQaItem(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Q&A item not found.' });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'qa' });
  return res.json({ success: true });
});

router.post('/cms/announcements', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const ann = db.upsertAnnouncement(req.body);
  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'CMS_ANNOUNCEMENT_SAVED',
    targetType: 'content',
    targetId: ann.id,
    details: `Saved announcement "${ann.title}" (active=${ann.isActive})`,
  });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'announcements' });
  return res.status(201).json({ announcement: ann });
});

router.delete('/cms/announcements/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const deleted = db.deleteAnnouncement(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Announcement not found.' });
  await db.flush();
  emitSocialEvent('cms:updated', { section: 'announcements' });
  return res.json({ success: true });
});

// Admin Media Upload (for Food Kuji dishes, Events, etc.)
router.post(
  '/media/upload',
  requireAdmin,
  (req: AuthenticatedRequest, res: Response, next) => {
    mediaUploadMiddleware.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Image upload failed.' });
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'Please select an image file to upload.' });
      }
      if (!ALLOWED_IMAGE_MIME.has(file.mimetype.toLowerCase())) {
        return res.status(400).json({ error: 'Only JPG, PNG, or WEBP images are allowed here.' });
      }
      const saved = await saveUploadedMedia(file);
      const binaryData =
        saved.storageProvider === 'local' ? file.buffer.toString('base64') : undefined;
      db.addMediaRecord({
        id: saved.id,
        uploaderId: req.user!.id,
        filename: saved.filename,
        originalName: saved.originalName,
        mediaType: saved.mediaType,
        mimeType: saved.mimeType,
        size: saved.size,
        url: saved.url,
        thumbnailUrl: saved.thumbnailUrl,
        storageProvider: saved.storageProvider,
        binaryData,
        createdAt: new Date().toISOString(),
      });
      await db.flush();
      return res.status(201).json({ file: saved, url: saved.url });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to upload image.' });
    }
  }
);

// Kuji Lottery Management (Unlimited Dishes CRUD)
router.get('/kuji', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const all = db.getKujiPrizes();
  const query = ((req.query.query as string) || '').toLowerCase().trim();
  const budgetTier = ((req.query.budgetTier as string) || 'all').trim();
  const category = ((req.query.category as string) || 'all').toLowerCase().trim();
  const status = ((req.query.status as string) || 'all').toLowerCase().trim();
  const pageRaw = req.query.page ? parseInt(req.query.page as string, 10) : 0;
  const limitRaw = req.query.limit ? parseInt(req.query.limit as string, 10) : 0;

  let filtered = [...all];
  if (query) {
    filtered = filtered.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.jpName.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        (p.category || '').toLowerCase().includes(query) ||
        String(p.budgetTier).includes(query)
    );
  }
  if (budgetTier !== 'all') {
    filtered = filtered.filter((p) => String(p.budgetTier) === budgetTier);
  }
  if (category !== 'all') {
    filtered = filtered.filter((p) => (p.category || 'Japanese').toLowerCase() === category);
  }
  if (status === 'active') {
    filtered = filtered.filter((p) => p.isActive);
  } else if (status === 'inactive') {
    filtered = filtered.filter((p) => !p.isActive);
  }

  const budgetTiers = Array.from(new Set(all.map((p) => String(p.budgetTier)))).sort(
    (a, b) => Number(a) - Number(b)
  );
  const categories = Array.from(new Set(all.map((p) => p.category || 'Japanese'))).sort();

  if (pageRaw > 0 && limitRaw > 0) {
    const total = filtered.length;
    const totalPages = Math.ceil(total / limitRaw) || 1;
    const paginated = filtered.slice((pageRaw - 1) * limitRaw, pageRaw * limitRaw);
    return res.json({
      prizes: paginated,
      budgetTiers,
      categories,
      totalCount: all.length,
      activeCount: all.filter((p) => p.isActive).length,
      pagination: { total, page: pageRaw, limit: limitRaw, totalPages },
    });
  }

  return res.json({
    prizes: filtered,
    budgetTiers,
    categories,
    totalCount: all.length,
    activeCount: all.filter((p) => p.isActive).length,
  });
});

router.post('/kuji', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { name, jpName, budgetTier, rarity, price, count, emoji, image, category, description, weight, isActive } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Dish name is required.' });
  }
  const tierDigits = String(budgetTier || '').replace(/[^\d]/g, '');
  if (!tierDigits || Number(tierDigits) <= 0) {
    return res.status(400).json({ error: 'A valid numeric budget tier (e.g. 500, 1000, 2000) is required.' });
  }

  const created = db.createKujiPrize(
    {
      name: String(name).trim(),
      jpName: jpName ? String(jpName).trim() : String(name).trim(),
      budgetTier: tierDigits,
      rarity: (['S', 'A', 'B', 'C'].includes(String(rarity)) ? rarity : 'A') as any,
      price: price ? String(price).trim() : `¥${Number(tierDigits).toLocaleString()}`,
      count: Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 50,
      emoji: emoji ? String(emoji).trim() : '🍱',
      image: typeof image === 'string' ? image.trim() : '',
      category: category ? String(category).trim() : 'Japanese',
      description: description ? String(description).trim() : '',
      weight: Number.isFinite(Number(weight)) ? Math.max(1, Math.floor(Number(weight))) : 20,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    },
    { id: req.user!.id, username: req.user!.username }
  );

  await db.flush();
  emitSocialEvent('cms:updated', { section: 'kuji', action: 'created', prizeId: created.id });
  return res.status(201).json({ prize: created });
});

router.patch('/kuji/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const {
    count,
    weight,
    rarity,
    isActive,
    name,
    jpName,
    price,
    budgetTier,
    description,
    emoji,
    image,
    category,
  } = req.body || {};

  const updates: any = {};
  if (count !== undefined && Number.isFinite(Number(count))) updates.count = Math.max(0, Math.floor(Number(count)));
  if (weight !== undefined && Number.isFinite(Number(weight))) updates.weight = Math.max(1, Math.floor(Number(weight)));
  if (typeof isActive === 'boolean') updates.isActive = isActive;
  if (rarity && ['S', 'A', 'B', 'C'].includes(String(rarity))) updates.rarity = rarity;
  if (typeof name === 'string' && name.trim()) updates.name = name.trim();
  if (typeof jpName === 'string') updates.jpName = jpName.trim();
  if (typeof price === 'string' && price.trim()) updates.price = price.trim();
  if (budgetTier !== undefined) {
    const digits = String(budgetTier).replace(/[^\d]/g, '');
    if (digits) updates.budgetTier = digits;
  }
  if (typeof description === 'string') updates.description = description.trim();
  if (typeof emoji === 'string' && emoji.trim()) updates.emoji = emoji.trim();
  if (typeof image === 'string') updates.image = image.trim();
  if (typeof category === 'string' && category.trim()) updates.category = category.trim();

  const updated = db.updateKujiPrize(id, updates);
  if (!updated) return res.status(404).json({ error: 'Kuji dish not found.' });

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'KUJI_PRIZE_UPDATED',
    targetType: 'kuji',
    targetId: id,
    details: `Updated Kuji dish "${updated.name}" (Tier ¥${updated.budgetTier}, ${updated.rarity}-tier, active=${updated.isActive}).`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  emitSocialEvent('cms:updated', { section: 'kuji', action: 'updated', prizeId: id });
  return res.json({ prize: updated });
});

router.delete('/kuji/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const deleted = db.deleteKujiPrize(id, { id: req.user!.id, username: req.user!.username });
  if (!deleted) return res.status(404).json({ error: 'Kuji dish not found.' });

  await db.flush();
  emitSocialEvent('cms:updated', { section: 'kuji', action: 'deleted', prizeId: id });
  return res.json({ success: true, id });
});

// ==========================================
// 7B. DAILY FOOD QUIZ MANAGEMENT & SCHEDULING
// ==========================================
router.get('/quizzes', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
    const source = typeof req.query.source === 'string' ? req.query.source.trim() : undefined;
    const validationStatus =
      typeof req.query.validationStatus === 'string'
        ? req.query.validationStatus.trim()
        : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : undefined;
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const data = await listAdminQuizzes({
      status,
      source,
      validationStatus,
      category,
      month,
      from,
      to,
      q,
    });
    return res.json(data);
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[GET /api/admin/quizzes] Error:', err);
    return res.status(500).json({ error: 'Failed to load Daily Food Quizzes.' });
  }
});

router.get('/quizzes/history', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const data = await getAdminQuizHistory({ from, to, category, q });
    return res.json(data);
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[GET /api/admin/quizzes/history] Error:', err);
    return res.status(500).json({ error: 'Failed to load quiz history.' });
  }
});

router.get('/quizzes/analytics', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : undefined;
    const data = await getAdminQuizAnalytics({ date, from, to });
    return res.json(data);
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[GET /api/admin/quizzes/analytics] Error:', err);
    return res.status(500).json({ error: 'Failed to load quiz analytics.' });
  }
});

router.post('/quizzes/check-duplicates', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { prompts, excludeQuizId } = req.body || {};
    if (!Array.isArray(prompts)) {
      return res.status(400).json({ error: 'prompts array is required.' });
    }
    const result = await findDuplicateQuestions(
      prompts.map((p: unknown) => String(p || '')),
      typeof excludeQuizId === 'string' ? excludeQuizId.trim() : undefined
    );
    return res.json(result);
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[POST /api/admin/quizzes/check-duplicates] Error:', err);
    return res.status(500).json({ error: 'Failed to check duplicate questions.' });
  }
});

router.get('/quizzes/ai/overview', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await reconcileDailyQuizSchedule();
    const overview = await getAiQuizGeneratorOverview();
    return res.json(overview);
  } catch (err: any) {
    console.error('[GET /api/admin/quizzes/ai/overview] Error:', err);
    return res.status(500).json({ error: 'Failed to load AI quiz generator overview.' });
  }
});

router.patch('/quizzes/ai/settings', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = await updateAiQuizSettings(req.body || {}, {
      id: req.user!.id,
      username: req.user!.username,
    });
    await reconcileDailyQuizSchedule();
    return res.json({ settings: updated });
  } catch (err: any) {
    const status = Number(err?.statusCode) || 500;
    const msg = status < 500 ? err.message : 'Failed to update AI quiz generator settings.';
    return res.status(status).json({ error: msg, code: err?.code });
  }
});

router.post('/quizzes/ai/generate-now', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const targetDate =
      typeof body.targetDate === 'string' && body.targetDate.trim()
        ? body.targetDate.trim()
        : null;
    const saveAsFallbackReserve = Boolean(body.saveAsFallbackReserve && !targetDate);
    const result = await generateSingleAiQuiz({
      targetDate,
      saveAsFallbackReserve,
      triggerType: 'manual_now',
      createdBy: req.user!.username,
    });
    await reconcileDailyQuizSchedule();
    const quiz = await getAdminQuizById(result.quizId);
    return res.status(201).json({ result, quiz });
  } catch (err: any) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    const classified = classifyGeminiFailure(err);
    const safeError = sanitizeAdminDiagnosticText(
      classified.adminSummary || err?.message || 'AI quiz generation is temporarily unavailable.'
    );
    return res.status(classified.httpStatus && classified.httpStatus >= 400 ? classified.httpStatus : 503).json({
      error: safeError,
      code: classified.category,
    });
  }
});

router.post('/quizzes/ai/generate-batch', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const rawDays = Number(body.days);
    const days = Number.isFinite(rawDays) ? Math.max(1, Math.min(31, Math.round(rawDays))) : 7;
    const startDate =
      typeof body.startDate === 'string' && body.startDate.trim()
        ? body.startDate.trim()
        : undefined;
    const includeFallbackReserve = body.includeFallbackReserve !== false;

    const result = await generateAiQuizBatch({
      days,
      startDate,
      includeFallbackReserve,
      triggerType: 'batch_schedule',
      createdBy: req.user!.username,
    });
    await reconcileDailyQuizSchedule();
    return res.status(201).json({ result });
  } catch (err: any) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    const classified = classifyGeminiFailure(err);
    return res.status(classified.httpStatus && classified.httpStatus >= 400 ? classified.httpStatus : 503).json({
      error: sanitizeAdminDiagnosticText(
        classified.adminSummary || 'Batch AI quiz generation failed.'
      ),
      code: classified.category,
    });
  }
});

router.post('/quizzes/ai/scheduler-tick', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await reconcileDailyQuizSchedule({ allowLiveAiFallback: true });
    const overview = await getAiQuizGeneratorOverview();
    return res.json({ success: true, overview });
  } catch (err: any) {
    console.error('[POST /api/admin/quizzes/ai/scheduler-tick] Error:', err);
    return res.status(500).json({ error: 'Scheduler check failed.' });
  }
});

router.get('/quizzes/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const quiz = await getAdminQuizById(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
    return res.json({ quiz });
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: 'Failed to load quiz details.' });
  }
});

router.post('/quizzes', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const created = await createAdminQuiz(req.body || {}, req.user!);
    return res.status(201).json({ quiz: created });
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        ...(err.details || {}),
      });
    }
    console.error('[POST /api/admin/quizzes] Error:', err);
    return res.status(500).json({ error: 'Failed to create Daily Food Quiz.' });
  }
});

router.patch('/quizzes/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const updated = await updateAdminQuiz(req.params.id, req.body || {}, req.user!);
    return res.json({ quiz: updated });
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        ...(err.details || {}),
      });
    }
    console.error('[PATCH /api/admin/quizzes/:id] Error:', err);
    return res.status(500).json({ error: 'Failed to update Daily Food Quiz.' });
  }
});

router.post('/quizzes/:id/publish', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const published = await publishAdminQuizNow(req.params.id, req.user!);
    return res.json({ quiz: published });
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        ...(err.details || {}),
      });
    }
    console.error('[POST /api/admin/quizzes/:id/publish] Error:', err);
    return res.status(500).json({ error: 'Failed to publish Daily Food Quiz.' });
  }
});

router.post(
  '/quizzes/:id/questions/:questionOrder/regenerate',
  requireAdmin,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const questionOrder = Number(req.params.questionOrder);
      if (!Number.isInteger(questionOrder) || questionOrder < 1 || questionOrder > 5) {
        return res.status(400).json({ error: 'questionOrder must be between 1 and 5.' });
      }
      const regen = await regenerateSingleQuizQuestion({
        quizId: req.params.id,
        questionOrder,
        admin: req.user!,
      });
      const quiz = await getAdminQuizById(req.params.id);
      return res.json({ regenerated: regen, quiz });
    } catch (err: any) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      const classified = classifyGeminiFailure(err);
      return res.status(classified.httpStatus && classified.httpStatus >= 400 ? classified.httpStatus : 503).json({
        error: sanitizeAdminDiagnosticText(
          classified.adminSummary || 'Question regeneration is temporarily unavailable.'
        ),
        code: classified.category,
      });
    }
  }
);

router.post('/quizzes/:id/review', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const action = req.body?.action;
    if (action !== 'approve' && action !== 'reject' && action !== 'pause') {
      return res.status(400).json({ error: 'action must be approve, reject, or pause.' });
    }
    const result = await reviewAiQuiz({
      quizId: req.params.id,
      action,
      reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      scheduledDate:
        req.body?.scheduledDate !== undefined ? req.body.scheduledDate : undefined,
      admin: req.user!,
    });
    await reconcileDailyQuizSchedule();
    const quiz = await getAdminQuizById(req.params.id);
    return res.json({ result, quiz });
  } catch (err: any) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[POST /api/admin/quizzes/:id/review] Error:', err);
    return res.status(500).json({ error: 'Failed to update quiz review status.' });
  }
});

router.delete('/quizzes/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await deleteAdminQuiz(req.params.id, req.user!);
    return res.json(result);
  } catch (err: any) {
    if (err instanceof QuizServiceError) {
      return res.status(err.statusCode).json({ error: err.message, code: err.code });
    }
    console.error('[DELETE /api/admin/quizzes/:id] Error:', err);
    return res.status(500).json({ error: 'Failed to delete Daily Food Quiz.' });
  }
});

// ==========================================
// 8. AUDIT LOGS & APPLICATION SETTINGS
// ==========================================
router.get('/logs/audit', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.max(1, Math.min(50, parseInt(req.query.limit as string) || 15));
  const actionFilter = ((req.query.action as string) || 'all').toUpperCase();

  let logs = db.getAuditLogs();
  if (actionFilter !== 'ALL') {
    logs = logs.filter((l) => l.action.includes(actionFilter));
  }

  const total = logs.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const paginated = logs.slice((page - 1) * limit, page * limit);

  return res.json({
    logs: paginated,
    pagination: { total, page, limit, totalPages },
  });
});

router.get('/settings', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({ settings: db.getSettings() });
});

router.patch('/settings', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const {
    maintenanceMode,
    maintenanceMessage,
    allowNewRegistrations,
    appTimezone,
    featureFlags,
  } = req.body;

  const updates: any = {
    requireRegistrationApproval: false,
  };
  if (typeof maintenanceMode === 'boolean') updates.maintenanceMode = maintenanceMode;
  if (typeof maintenanceMessage === 'string') updates.maintenanceMessage = maintenanceMessage;
  if (typeof allowNewRegistrations === 'boolean') updates.allowNewRegistrations = allowNewRegistrations;
  if (typeof appTimezone === 'string' && appTimezone.trim()) {
    if (!isValidTimeZone(appTimezone.trim())) {
      return res.status(400).json({ error: 'Invalid IANA timezone identifier.' });
    }
    updates.appTimezone = appTimezone.trim();
  }
  if (featureFlags && typeof featureFlags === 'object') {
    const current = db.getSettings().featureFlags;
    updates.featureFlags = { ...current, ...featureFlags };
  }

  const updated = db.updateSettings(updates);

  db.addAuditLog({
    adminId: req.user!.id,
    adminUsername: req.user!.username,
    action: 'APP_SETTINGS_UPDATED',
    targetType: 'settings',
    details: `Updated platform settings. Maintenance=${updated.maintenanceMode}, RegsAllowed=${updated.allowNewRegistrations}, Timezone=${updated.appTimezone || 'Asia/Tokyo'}`,
    ipAddress: req.ip || req.socket.remoteAddress,
  });

  await db.flush();
  await reconcileDailyQuizSchedule().catch(() => {});
  emitSocialEvent('settings:updated', { settings: updated });
  return res.json({ settings: updated });
});

export default router;
