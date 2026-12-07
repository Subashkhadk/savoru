import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';

import {
  db,
  hashPassword,
  verifyPassword,
  MediaAttachment,
  User,
  isUserApprovedStatus,
} from './server/store';
import {
  generateToken,
  requireAuth,
  requireTokenOnly,
  getOptionalActiveUser,
  getStatusRejectionPayload,
  isAdminRole,
  AuthenticatedRequest,
} from './server/auth';
import adminRoutes from './server/adminRoutes';
import subscriptionRoutes from './server/subscriptionRoutes';
import {
  UPLOADS_ROOT,
  mediaUploadMiddleware,
  saveUploadedMedia,
  deleteStoredMedia,
  isCloudinaryConfigured,
  ALLOWED_IMAGE_MIME,
} from './server/mediaStorage';
import { initRealtime, emitSocialEvent, closeRealtime } from './server/realtime';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { pgSync } from './server/pgPersistence.ts';
import {
  discoverDestination,
  reverseGeocodeCoords,
  geocodeLocationText,
  autocompleteLocations,
  getPlaceDetailById,
  getFoodDetail,
  getLocationAdaptiveFeed,
  executeGlobalSearch,
  isGeminiAvailable,
  isGeminiQuotaError,
  markGeminiCooldown,
} from './server/discoveryService';
import {
  translateTexts,
  normalizeLanguageCode,
  getWorldwideLanguageCatalog,
  isValidWorldwideLanguageCode,
} from './server/translationService';
import {
  generateUniversalAiReply,
  buildAiQuotaFallbackReply,
  checkAiRateLimit,
  AiServiceError,
  listUserAiConversations,
  upsertUserAiConversation,
  deleteUserAiConversation,
  clearUserAiConversations,
  resolveActiveModel,
} from './server/aiService';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(
  express.json({
    limit: '5mb',
    verify: (req: any, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/subscription/webhook')) {
        req.rawBody = buf;
      }
    },
  })
);

// Serve persisted user uploads (photos & videos), with Cloud SQL binary fallback across container rebuilds
app.use('/uploads', express.static(UPLOADS_ROOT));
app.get('/uploads/:subFolder/:filename', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const filename = path.basename(req.params.filename || '');
    if (!filename) return next();
    const media = await pgSync.fetchMediaBinaryByFilename(filename);
    if (!media) return next();
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(media.buffer);
  } catch (err) {
    return next(err);
  }
});

// Lazily hydrate store from Cloud SQL on first API request (never blocks server startup)
app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await db.ensureLoaded();
    return next();
  } catch (err) {
    console.error('[CloudSQL] Lazy hydration error:', err);
    return res.status(503).json({ error: 'Database initialization temporarily unavailable.' });
  }
});

// ==========================================
// MOUNT API ROUTERS
// ==========================================
app.use('/api/admin', adminRoutes);
app.use('/api/subscription', subscriptionRoutes);

// Initialize GoogleGenAI SDK with recommended header
const apiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;
if (apiKey) {
  aiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizePublicUser(user: User, viewerId?: string) {
  const { passwordHash, salt, hash, resetCodeHash, resetCodeExpiresAt, ...safe } = user as any;
  const subStatus = db.getUserSubscriptionStatus(user.id);
  const followStats = db.getFollowStats(user.id, viewerId);
  return {
    ...safe,
    preferredLanguage: user.preferredLanguage || 'en',
    isApproved: isUserApprovedStatus(user.status),
    isPremium: subStatus.isPremium,
    subscription: subStatus.subscription,
    rewardPoints: subStatus.rewardPoints,
    availablePoints: subStatus.availablePoints,
    ...followStats,
  };
}

function sanitizePublicProfileUser(
  user: User,
  viewerId?: string,
  stats?: { postsCount?: number; totalLikesReceived?: number }
) {
  const subStatus = db.getUserSubscriptionStatus(user.id);
  const followStats = db.getFollowStats(user.id, viewerId);
  return {
    id: user.id,
    name: user.name || user.username,
    username: user.username,
    avatar: user.avatar || '',
    coverPhoto: user.coverPhoto || '',
    bio: user.bio || '',
    country: user.country || '',
    city: user.city || '',
    createdAt: user.createdAt,
    isPremium: subStatus.isPremium,
    followersCount: followStats.followersCount,
    followingCount: followStats.followingCount,
    isFollowing: followStats.isFollowing,
    isFollowedByMe: followStats.isFollowedByMe,
    postsCount: stats?.postsCount ?? 0,
    totalLikesReceived: stats?.totalLikesReceived ?? 0,
  };
}

function extractHashtags(rawHashtags: unknown, text?: string): string[] {
  const tags = new Set<string>();
  if (Array.isArray(rawHashtags)) {
    for (const item of rawHashtags) {
      if (typeof item === 'string') {
        const cleaned = item.trim().replace(/^#+/, '').toLowerCase();
        if (cleaned) tags.add(cleaned);
      }
    }
  } else if (typeof rawHashtags === 'string') {
    for (const part of rawHashtags.split(/[\s,]+/)) {
      const cleaned = part.trim().replace(/^#+/, '').toLowerCase();
      if (cleaned) tags.add(cleaned);
    }
  }
  if (typeof text === 'string') {
    const matches = text.match(/#([a-zA-Z0-9_\u3040-\u30ff\u4e00-\u9faf]+)/g);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.slice(1).toLowerCase();
        if (cleaned) tags.add(cleaned);
      }
    }
  }
  return Array.from(tags).slice(0, 12);
}

async function sendRecoveryEmailIfConfigured(email: string, username: string, code: string): Promise<boolean> {
  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) return false;
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'SAVORU <onboarding@resend.dev>',
        to: [email],
        subject: 'SAVORU Account Password Reset Code',
        html: `<p>Hello @${username},</p><p>Your SAVORU password reset code is: <strong style="font-size:20px;letter-spacing:4px;">${code}</strong></p><p>This code expires in 30 minutes.</p>`,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

// ==========================================
// PUBLIC PLATFORM STATUS & FEATURE FLAGS
// ==========================================
app.get(['/api/public/status', '/api/public/status/'], (_req: Request, res: Response) => {
  const settings = db.getSettings();
  return res.json({
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
    allowNewRegistrations: settings.allowNewRegistrations,
    requireRegistrationApproval: settings.requireRegistrationApproval,
    featureFlags: settings.featureFlags,
    storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local',
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
  });
});

app.get(['/api/config/maps', '/api/config/maps/'], (_req: Request, res: Response) => {
  return res.json({
    apiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '',
  });
});

// ==========================================
// MEDIA UPLOAD ENDPOINTS (MULTIPART PHOTO & VIDEO)
// ==========================================
app.post(
  ['/api/media/avatar', '/api/media/avatar/'],
  (req: Request, res: Response, next: NextFunction) => {
    mediaUploadMiddleware.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Invalid image upload.' });
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'Please select an image file to upload.' });
      }
      if (!ALLOWED_IMAGE_MIME.has(file.mimetype.toLowerCase())) {
        return res.status(400).json({ error: 'Profile pictures must be JPG, PNG, or WEBP images.' });
      }

      const saved = await saveUploadedMedia(file);
      db.addMediaRecord({
        id: saved.id,
        uploaderId: 'registration-or-profile',
        filename: saved.filename,
        originalName: saved.originalName,
        mediaType: 'image',
        mimeType: saved.mimeType,
        size: saved.size,
        url: saved.url,
        thumbnailUrl: saved.thumbnailUrl,
        storageProvider: saved.storageProvider,
        binaryData: file.size <= 5 * 1024 * 1024 ? file.buffer.toString('base64') : undefined,
        createdAt: new Date().toISOString(),
      });
      await db.flush();

      return res.status(201).json({ file: saved });
    } catch (error: any) {
      return res.status(400).json({ error: error.message || 'Avatar upload failed.' });
    }
  }
);

app.post(
  ['/api/media/upload', '/api/media/upload/'],
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    mediaUploadMiddleware.array('files', 6)(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Media upload rejected.' });
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      if (uploadedFiles.length === 0) {
        return res.status(400).json({ error: 'No media files received.' });
      }

      const savedList = [];
      for (const file of uploadedFiles) {
        const saved = await saveUploadedMedia(file);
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
          binaryData: file.size <= 5 * 1024 * 1024 ? file.buffer.toString('base64') : undefined,
          createdAt: new Date().toISOString(),
        });
        savedList.push(saved);
      }

      await db.flush();
      return res.status(201).json({ files: savedList });
    } catch (error: any) {
      return res.status(400).json({ error: error.message || 'Failed to store uploaded media.' });
    }
  }
);

// ==========================================
// USER AUTHENTICATION & ACCOUNT RECOVERY
// ==========================================
app.post(['/api/auth/google', '/api/auth/google/'], async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body;
    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({ error: 'Google ID token is required.' });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email) {
      return res.status(400).json({ error: 'Google account did not provide an email address.' });
    }

    const existing =
      db.getUsers().find((u) => u.firebaseUid === decoded.uid) ||
      (await db.findOrFetchUserByEmailOrUsername(decoded.email));

    if (!existing && !db.getSettings().allowNewRegistrations) {
      return res.status(403).json({
        error: 'New user registrations are currently disabled by administrator.',
      });
    }

    const user = await db.upsertGoogleUser({
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      avatar: decoded.picture,
    });

    if (!isUserApprovedStatus(user.status)) {
      const rejection = getStatusRejectionPayload(user);
      return res.status(403).json({
        ...rejection,
        user: sanitizePublicUser(user),
      });
    }

    await db.flush();
    const token = generateToken(user);
    const safeUser = sanitizePublicUser(user, user.id);

    if (!existing) {
      emitSocialEvent('admin:user_registered', { user: safeUser }, { adminOnly: true });
    }

    return res.json({
      token,
      user: safeUser,
      isApproved: true,
      pendingApproval: false,
    });
  } catch (err: any) {
    console.error('[POST /api/auth/google] Error:', err);
    return res.status(401).json({ error: 'Invalid or expired Google authentication token.' });
  }
});

app.post(['/api/auth/login', '/api/auth/login/'], async (req: Request, res: Response) => {
  const { email, username, identifier: rawIdentifier, password } = req.body;
  const identifier = rawIdentifier || email || username;

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Username/email and password are required.' });
  }

  const user = await db.findOrFetchUserByEmailOrUsername(String(identifier).trim());
  if (!user) {
    return res.status(401).json({ error: 'Invalid username/email or password.' });
  }

  const isMatch = verifyPassword(password, user.passwordHash, user.salt);
  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid username/email or password.' });
  }

  let activeUser = user;
  if (activeUser.status === 'pending') {
    activeUser =
      db.updateUser(activeUser.id, {
        status: 'approved',
        isApproved: true,
        approvedBy: 'auto',
        approvedAt: new Date().toISOString(),
      }) || activeUser;
  }

  if (!isUserApprovedStatus(activeUser.status)) {
    const rejection = getStatusRejectionPayload(activeUser);
    return res.status(403).json({
      ...rejection,
      user: sanitizePublicUser(activeUser),
    });
  }

  const updated = db.updateUser(activeUser.id, { lastLoginAt: new Date().toISOString() }) || activeUser;
  await db.flush();
  const token = generateToken(updated);

  return res.json({
    token,
    user: sanitizePublicUser(updated, updated.id),
  });
});

app.post(['/api/auth/register', '/api/auth/register/'], async (req: Request, res: Response) => {
  const settings = db.getSettings();
  if (!settings.allowNewRegistrations) {
    return res.status(403).json({ error: 'New user registrations are currently disabled by administrator.' });
  }

  const { name, username, email, password, country, bio, avatar, preferredLanguage } = req.body;

  if (
    !name ||
    !String(name).trim() ||
    !username ||
    !String(username).trim() ||
    !email ||
    !String(email).trim() ||
    !password
  ) {
    return res.status(400).json({ error: 'Full name, username, email, and password are required.' });
  }

  const cleanName = String(name).trim();
  const cleanUsername = String(username).trim().toLowerCase();
  const cleanEmail = String(email).trim().toLowerCase();

  if (!/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
    return res.status(400).json({
      error: 'Username must be 3–30 characters using only letters, numbers, underscores, dots, or hyphens.',
    });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existingEmail = await db.findOrFetchUserByEmailOrUsername(cleanEmail);
  if (existingEmail) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const existingUsername = await db.findOrFetchUserByEmailOrUsername(cleanUsername);
  if (existingUsername) {
    return res.status(409).json({ error: 'Username is already taken.' });
  }

  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(password);

  const newUser: User = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash: hash,
    salt,
    role: 'user',
    status: 'approved',
    isApproved: true,
    approvedBy: 'auto',
    approvedAt: now,
    country: typeof country === 'string' ? country.trim() : '',
    city: '',
    locationSource: typeof country === 'string' && country.trim() ? 'manual' : '',
    preferredLanguage: normalizeLanguageCode(typeof preferredLanguage === 'string' ? preferredLanguage : 'en'),
    bio: typeof bio === 'string' ? bio.trim().slice(0, 280) : '',
    createdAt: now,
    lastLoginAt: now,
    avatar:
      typeof avatar === 'string' && avatar.trim()
        ? avatar.trim()
        : `https://i.pravatar.cc/150?u=${encodeURIComponent(cleanUsername)}`,
  };

  db.addUser(newUser);
  await db.flush();
  const token = generateToken(newUser);
  const safeUser = sanitizePublicUser(newUser, newUser.id);

  emitSocialEvent('admin:user_registered', { user: safeUser }, { adminOnly: true });

  return res.status(201).json({
    token,
    pendingApproval: false,
    isApproved: true,
    user: safeUser,
    message: 'Welcome to SAVORU! Your account is approved and ready to use.',
  });
});

app.get(['/api/auth/me', '/api/auth/me/'], requireTokenOnly, async (req: AuthenticatedRequest, res: Response) => {
  let user = req.user!;
  if (user.status === 'pending') {
    user =
      db.updateUser(user.id, {
        status: 'approved',
        isApproved: true,
        approvedBy: 'auto',
        approvedAt: new Date().toISOString(),
      }) || user;
    await db.flush();
  }
  return res.json({
    user: sanitizePublicUser(user, user.id),
    pendingApproval: false,
    isApproved: isUserApprovedStatus(user.status),
  });
});

function buildProfileLocationUpdates(body: Record<string, any>): Partial<User> {
  const updates: Partial<User> = {};
  const {
    name,
    bio,
    country,
    city,
    locationRegion,
    locationCountryCode,
    locationFlag,
    locationLat,
    locationLng,
    locationSource,
    avatar,
    coverPhoto,
    preferredLanguage,
  } = body || {};

  if (typeof name === 'string' && name.trim()) updates.name = name.trim().slice(0, 60);
  if (typeof bio === 'string') updates.bio = bio.trim().slice(0, 280);
  if (typeof country === 'string') updates.country = country.trim().slice(0, 80);
  if (typeof city === 'string') updates.city = city.trim().slice(0, 80);
  if (typeof locationRegion === 'string') updates.locationRegion = locationRegion.trim().slice(0, 80);
  if (typeof locationCountryCode === 'string') {
    updates.locationCountryCode = locationCountryCode.trim().toUpperCase().slice(0, 4);
  }
  if (typeof locationFlag === 'string') updates.locationFlag = locationFlag.trim().slice(0, 12);
  if (locationLat === null) {
    updates.locationLat = null;
  } else if (typeof locationLat === 'number' && Number.isFinite(locationLat)) {
    updates.locationLat = locationLat;
  }
  if (locationLng === null) {
    updates.locationLng = null;
  } else if (typeof locationLng === 'number' && Number.isFinite(locationLng)) {
    updates.locationLng = locationLng;
  }
  if (locationSource === 'manual' || locationSource === 'gps' || locationSource === '') {
    updates.locationSource = locationSource;
  }
  if (typeof avatar === 'string' && avatar.trim()) updates.avatar = avatar.trim();
  if (typeof coverPhoto === 'string') updates.coverPhoto = coverPhoto.trim();
  if (typeof preferredLanguage === 'string' && preferredLanguage.trim()) {
    updates.preferredLanguage = normalizeLanguageCode(preferredLanguage);
  }
  return updates;
}

app.patch(['/api/auth/profile', '/api/auth/profile/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const updates = buildProfileLocationUpdates(req.body);
  const updated = db.updateUser(user.id, updates) || user;
  await db.flush();
  const safe = sanitizePublicUser(updated, updated.id);
  emitSocialEvent('user:profile_updated', { user: safe });
  return res.json({ user: safe });
});

app.patch(['/api/users/me', '/api/users/me/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const updates = buildProfileLocationUpdates(req.body);
  const updated = db.updateUser(user.id, updates) || user;
  await db.flush();
  const safe = sanitizePublicUser(updated, updated.id);
  emitSocialEvent('user:profile_updated', { user: safe });
  return res.json({ user: safe });
});

app.post(['/api/auth/change-password', '/api/auth/change-password/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }
  if (!verifyPassword(currentPassword, user.passwordHash, user.salt)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const { hash, salt } = hashPassword(newPassword);
  db.updateUser(user.id, { passwordHash: hash, salt });
  await db.flush();
  return res.json({ message: 'Password updated successfully.' });
});

app.post(['/api/auth/forgot-password', '/api/auth/forgot-password/'], async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Email address is required.' });
  }

  const user = await db.findOrFetchUserByEmailOrUsername(email.trim().toLowerCase());
  if (!user) {
    return res.json({
      sent: false,
      emailConfigured: Boolean(process.env.RESEND_API_KEY),
      message: 'If an account matches that email, recovery instructions have been initiated.',
    });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.updateUser(user.id, {
    resetCodeHash: codeHash,
    resetCodeExpiresAt: expiresAt,
  });

  const emailed = await sendRecoveryEmailIfConfigured(user.email, user.username, code);

  if (!emailed) {
    db.notifyAdmins({
      type: 'system',
      title: 'Password recovery requested',
      message: `@${user.username} (${user.email}) requested a password reset. Issue a reset code in Admin -> Users if needed.`,
      actorId: user.id,
      actorUsername: user.username,
      referenceId: user.id,
    });
  }

  await db.flush();

  return res.json({
    sent: emailed,
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
    message: emailed
      ? 'A 6-digit recovery code has been sent to your email address.'
      : 'Recovery request recorded. Email delivery is not configured on this server—please contact an administrator to receive your 6-digit recovery code.',
  });
});

app.post(['/api/auth/reset-password', '/api/auth/reset-password/'], async (req: Request, res: Response) => {
  const { email, code, newPassword } = req.body;
  if (!email || !code || !newPassword) {
    return res.status(400).json({ error: 'Email, recovery code, and new password are required.' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const user = await db.findOrFetchUserByEmailOrUsername(String(email).trim().toLowerCase());
  if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt) {
    return res.status(400).json({ error: 'Invalid or expired recovery code.' });
  }

  if (new Date(user.resetCodeExpiresAt).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Recovery code has expired. Please request a new one.' });
  }

  const providedHash = crypto.createHash('sha256').update(String(code).trim()).digest('hex');
  if (providedHash !== user.resetCodeHash) {
    return res.status(400).json({ error: 'Invalid recovery code.' });
  }

  const { hash, salt } = hashPassword(newPassword);
  db.updateUser(user.id, {
    passwordHash: hash,
    salt,
    resetCodeHash: undefined,
    resetCodeExpiresAt: undefined,
  });
  await db.flush();

  return res.json({ message: 'Password has been reset successfully. You can now sign in.' });
});

// ==========================================
// POSTS, LIKES, COMMENTS, SHARES & REPORTS
// ==========================================
app.get(['/api/posts', '/api/posts/'], async (req: Request, res: Response) => {
  const viewer = await getOptionalActiveUser(req);
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const hashtagFilter = typeof req.query.hashtag === 'string' ? req.query.hashtag.trim().replace(/^#+/, '').toLowerCase() : '';
  const authorIdFilter = typeof req.query.authorId === 'string' ? req.query.authorId.trim() : '';
  const qFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  let list = db.getPosts().filter((p) => p.status === 'published');

  if (categoryFilter && categoryFilter !== 'all') {
    list = list.filter((p) => p.category.toLowerCase() === categoryFilter);
  }
  if (hashtagFilter) {
    list = list.filter((p) => (p.hashtags || []).some((h) => h.toLowerCase() === hashtagFilter));
  }
  if (authorIdFilter) {
    list = list.filter((p) => p.author.id === authorIdFilter);
  }
  if (qFilter) {
    list = list.filter(
      (p) =>
        p.dish.toLowerCase().includes(qFilter) ||
        p.description.toLowerCase().includes(qFilter) ||
        p.location.toLowerCase().includes(qFilter) ||
        p.author.username.toLowerCase().includes(qFilter) ||
        (p.hashtags || []).some((h) => h.toLowerCase().includes(qFilter))
    );
  }

  // Sort featured posts first while keeping chronological discovery
  list.sort((a, b) => {
    if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) {
      return a.isFeatured ? -1 : 1;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const enriched = list.map((p) => db.enrichPost(p, viewer?.id));
  return res.json(enriched);
});

app.get(['/api/posts/:id', '/api/posts/:id/'], async (req: Request, res: Response) => {
  const viewer = await getOptionalActiveUser(req);
  const post = db.getPostById(req.params.id);
  if (!post) {
    return res.status(404).json({ error: 'Post not found.' });
  }
  const canViewNonPublished =
    Boolean(viewer) && (viewer!.id === post.author.id || isAdminRole(viewer!.role));
  if (post.status !== 'published' && !canViewNonPublished) {
    return res.status(404).json({ error: 'Post not found.' });
  }
  return res.json(db.enrichPost(post, viewer?.id));
});

app.post(['/api/posts', '/api/posts/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const {
    dish,
    description,
    location,
    locationCountry,
    locationCity,
    locationLat,
    locationLng,
    image,
    videoUrl,
    media,
    category,
    hashtags,
    status,
    repostOf,
  } = req.body;

  if (!dish || !description) {
    return res.status(400).json({ error: 'Dish title and caption are required.' });
  }

  const targetStatus: 'published' | 'draft' = status === 'draft' ? 'draft' : 'published';

  if (targetStatus === 'published') {
    const check = db.canUseFeature(user.id, 'post');
    if (!check.allowed) {
      return res.status(403).json({
        error: 'QUOTA_EXCEEDED',
        feature: 'post',
        message: check.message,
        status: check.status,
      });
    }
  }

  const normalizedMedia: MediaAttachment[] = Array.isArray(media)
    ? media
        .filter((m: any) => m && typeof m.url === 'string' && m.url.trim())
        .map((m: any, i: number) => ({
          id: m.id || `m-${Date.now()}-${i}`,
          url: m.url.trim(),
          mediaType: m.mediaType === 'video' ? 'video' : 'image',
          mimeType: m.mimeType,
          thumbnailUrl: m.thumbnailUrl,
        }))
    : [];

  if (normalizedMedia.length === 0) {
    if (typeof videoUrl === 'string' && videoUrl.trim()) {
      normalizedMedia.push({ id: `m-${Date.now()}-0`, url: videoUrl.trim(), mediaType: 'video' });
    } else if (typeof image === 'string' && image.trim()) {
      normalizedMedia.push({ id: `m-${Date.now()}-0`, url: image.trim(), mediaType: 'image' });
    }
  }

  const primaryImage =
    normalizedMedia.find((m) => m.mediaType === 'image')?.url ||
    (typeof image === 'string' && image.trim()) ||
    'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=800';
  const primaryVideo =
    normalizedMedia.find((m) => m.mediaType === 'video')?.url ||
    (typeof videoUrl === 'string' && videoUrl.trim()) ||
    undefined;

  const parsedHashtags = extractHashtags(hashtags, description);
  const cleanLocation =
    typeof location === 'string' && location.trim() ? location.trim() : 'World Discovery';

  const newPost = {
    id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: {
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      avatar: user.avatar || `https://i.pravatar.cc/150?u=${user.username}`,
    },
    dish: String(dish).trim(),
    image: primaryImage,
    videoUrl: primaryVideo,
    media: normalizedMedia,
    hashtags: parsedHashtags,
    description: String(description).trim(),
    location: cleanLocation,
    ...(typeof locationCountry === 'string' && locationCountry.trim()
      ? { locationCountry: locationCountry.trim() }
      : {}),
    ...(typeof locationCity === 'string' && locationCity.trim()
      ? { locationCity: locationCity.trim() }
      : {}),
    ...(typeof locationLat === 'number' && Number.isFinite(locationLat) ? { locationLat } : {}),
    ...(typeof locationLng === 'number' && Number.isFinite(locationLng) ? { locationLng } : {}),
    likes: 0,
    sharesCount: 0,
    category: typeof category === 'string' && category.trim() ? category.trim() : 'Community',
    status: targetStatus,
    ...(repostOf ? { repostOf: String(repostOf) } : {}),
    createdAt: new Date().toISOString(),
  };

  db.addPost(newPost);

  let rewardPointsAwarded = 0;
  let rewardPoints = user.rewardPoints || 0;
  let availablePoints = db.getAvailablePoints(user.id);

  if (targetStatus === 'published') {
    db.recordFeatureUse(user.id, 'post');
    if (!repostOf) {
      const rewardResult = db.awardPointsForPost(user.id, newPost.id);
      rewardPointsAwarded = rewardResult.pointsAwarded;
      rewardPoints = rewardResult.rewardPoints;
      availablePoints = rewardResult.availablePoints;
    }
  }

  const enriched = db.enrichPost(newPost, user.id);
  await db.flush();
  if (targetStatus === 'published') {
    emitSocialEvent('post:created', { post: enriched });
  }
  if (rewardPointsAwarded > 0) {
    emitSocialEvent(
      'points:updated',
      { userId: user.id, rewardPoints, availablePoints, delta: rewardPointsAwarded },
      { userIds: [user.id] }
    );
  }

  return res.status(201).json({
    ...enriched,
    rewardPointsAwarded,
    rewardPoints,
    availablePoints,
  });
});

app.patch(['/api/posts/:id', '/api/posts/:id/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.getPosts().find((p) => p.id === id);

  if (!existing) {
    return res.status(404).json({ error: 'Post not found.' });
  }

  const user = req.user!;
  if (existing.author.id !== user.id && !isAdminRole(user.role)) {
    return res.status(403).json({ error: 'You do not have permission to edit this post.' });
  }

  const { dish, description, location, image, videoUrl, media, hashtags, category, status } = req.body;
  const wasPublished = existing.status === 'published';
  const nextStatus: 'published' | 'draft' | 'flagged' | 'hidden' =
    status === 'published' || status === 'draft' ? status : existing.status;

  if (!wasPublished && nextStatus === 'published') {
    const check = db.canUseFeature(user.id, 'post');
    if (!check.allowed) {
      return res.status(403).json({
        error: 'QUOTA_EXCEEDED',
        feature: 'post',
        message: check.message,
        status: check.status,
      });
    }
  }

  const nextDescription = typeof description === 'string' && description.trim() ? description.trim() : existing.description;
  const parsedHashtags = hashtags !== undefined ? extractHashtags(hashtags, nextDescription) : existing.hashtags;

  const updated = db.updatePost(id, {
    ...(typeof dish === 'string' && dish.trim() ? { dish: dish.trim() } : {}),
    description: nextDescription,
    ...(typeof location === 'string' && location.trim() ? { location: location.trim() } : {}),
    ...(typeof image === 'string' && image.trim() ? { image: image.trim() } : {}),
    ...(typeof videoUrl === 'string' ? { videoUrl: videoUrl.trim() || undefined } : {}),
    ...(Array.isArray(media) ? { media } : {}),
    ...(parsedHashtags ? { hashtags: parsedHashtags } : {}),
    ...(typeof category === 'string' && category.trim() ? { category: category.trim() } : {}),
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  });

  let rewardPointsAwarded = 0;
  if (!wasPublished && updated?.status === 'published' && !updated.repostOf) {
    db.recordFeatureUse(user.id, 'post');
    const rewardRes = db.awardPointsForPost(user.id, updated.id);
    rewardPointsAwarded = rewardRes.pointsAwarded;
  }

  const enriched = updated ? db.enrichPost(updated, user.id) : null;
  await db.flush();
  if (enriched) {
    emitSocialEvent('post:updated', { post: enriched });
  }

  return res.json({
    ...enriched,
    rewardPointsAwarded,
    rewardPoints: db.getUserById(user.id)?.rewardPoints || 0,
    availablePoints: db.getAvailablePoints(user.id),
  });
});

app.delete(['/api/posts/:id', '/api/posts/:id/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const existing = db.getPostById(id);
  if (!existing) {
    return res.status(404).json({ error: 'Post not found.' });
  }
  const user = req.user!;
  if (existing.author.id !== user.id && !isAdminRole(user.role)) {
    return res.status(403).json({ error: 'You do not have permission to delete this post.' });
  }

  if (Array.isArray(existing.media)) {
    existing.media.forEach((m) => deleteStoredMedia(m.url));
  } else if (existing.image) {
    deleteStoredMedia(existing.image);
  }

  db.deletePost(id);
  await db.flush();
  emitSocialEvent('post:deleted', { postId: id });
  return res.json({ message: 'Post deleted.', postId: id });
});

app.post(['/api/posts/:id/share', '/api/posts/:id/share/'], async (req: Request, res: Response) => {
  const sharesCount = db.incrementPostShare(req.params.id);
  if (sharesCount === null) {
    return res.status(404).json({ error: 'Post not found.' });
  }
  await db.flush();
  emitSocialEvent('post:shared', { postId: req.params.id, sharesCount });
  return res.json({ postId: req.params.id, sharesCount });
});

app.get(['/api/posts/:id/likes', '/api/posts/:id/likes/'], (req: Request, res: Response) => {
  try {
    const post = db.getPostById(req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    const likes = db.getPostLikes(post.id);
    return res.json({
      postId: post.id,
      totalCount: likes.length + Math.max(0, post.likes || 0),
      users: likes,
    });
  } catch (err: any) {
    console.error('[GET /api/posts/:id/likes] Error:', err);
    return res.status(500).json({ error: 'Failed to load post likes.' });
  }
});

app.post(['/api/posts/:id/like', '/api/posts/:id/like/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const postId = req.params.id;
    if (!postId || !postId.trim()) {
      return res.status(400).json({ error: 'Valid post ID is required.' });
    }

    const result = db.togglePostLike(postId, user);
    if (!result) {
      return res.status(404).json({ error: 'Post not found or was removed.' });
    }

    let notif: any = null;
    if (result.liked && result.post.author.id !== user.id && result.post.author.id !== 'anon-user') {
      notif = db.addNotification({
        userId: result.post.author.id,
        type: 'like',
        title: 'New like on your post',
        message: `@${user.username} liked "${result.post.dish}"`,
        actorId: user.id,
        actorUsername: user.username,
        actorAvatar: user.avatar,
        referenceId: result.post.id,
      });
    }

    await db.flush();

    emitSocialEvent('post:liked', {
      postId: result.postId,
      likesCount: result.likesCount,
      likedUsersPreview: result.likedUsersPreview,
      actorId: user.id,
      liked: result.liked,
    });

    if (notif) {
      emitSocialEvent('notification:created', { notification: notif }, { userIds: [result.post.author.id] });
    }

    return res.json(result);
  } catch (err: any) {
    console.error('[POST /api/posts/:id/like] Error toggling like:', err);
    return res.status(500).json({ error: err?.message || 'Failed to update like in database.' });
  }
});

app.get(['/api/posts/:id/comments', '/api/posts/:id/comments/'], (req: Request, res: Response) => {
  const post = db.getPostById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 0;
  const offsetRaw = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.floor(limitRaw) : undefined;
  const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;

  const result = db.getPostCommentsPaginated(post.id, {
    includeHidden: false,
    limit,
    offset,
  });

  return res.json({
    postId: post.id,
    ...result,
  });
});

app.post(['/api/posts/:id/comments', '/api/posts/:id/comments/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { text, parentId } = req.body;
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Comment text cannot be empty.' });
  }
  if (text.trim().length > 1000) {
    return res.status(400).json({ error: 'Comment must be 1,000 characters or fewer.' });
  }

  const post = db.getPostById(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });

  const comment = db.addComment({
    postId: post.id,
    user,
    text: text.trim(),
    parentId: parentId || null,
  });

  if (!comment) {
    return res.status(404).json({ error: 'Post not found.' });
  }

  const totalComments = db.getPostComments(post.id, false).length;

  let authorNotif: any = null;
  if (post.author.id !== user.id && post.author.id !== 'anon-user') {
    authorNotif = db.addNotification({
      userId: post.author.id,
      type: 'comment',
      title: parentId ? 'New reply on your post' : 'New comment on your post',
      message: `@${user.username}: "${comment.text.slice(0, 60)}"`,
      actorId: user.id,
      actorUsername: user.username,
      actorAvatar: user.avatar,
      referenceId: post.id,
    });
  }

  let parentNotif: any = null;
  let parentUserId: string | null = null;
  if (parentId) {
    const parentComment = db.getCommentById(parentId);
    if (parentComment && parentComment.userId !== user.id && parentComment.userId !== post.author.id) {
      parentUserId = parentComment.userId;
      parentNotif = db.addNotification({
        userId: parentComment.userId,
        type: 'reply',
        title: 'New reply to your comment',
        message: `@${user.username} replied: "${comment.text.slice(0, 60)}"`,
        actorId: user.id,
        actorUsername: user.username,
        actorAvatar: user.avatar,
        referenceId: post.id,
      });
    }
  }

  await db.flush();

  emitSocialEvent('comment:created', { postId: post.id, comment, commentsCount: totalComments });
  if (authorNotif) {
    emitSocialEvent('notification:created', { notification: authorNotif }, { userIds: [post.author.id] });
  }
  if (parentNotif && parentUserId) {
    emitSocialEvent('notification:created', { notification: parentNotif }, { userIds: [parentUserId] });
  }

  return res.status(201).json({ comment, commentsCount: totalComments });
});

app.patch(['/api/comments/:commentId', '/api/comments/:commentId/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const existing = db.getCommentById(req.params.commentId);
  if (!existing) return res.status(404).json({ error: 'Comment not found.' });
  const user = req.user!;
  if (existing.userId !== user.id && !isAdminRole(user.role)) {
    return res.status(403).json({ error: 'You cannot edit another user’s comment.' });
  }
  const { text } = req.body;
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Comment text cannot be empty.' });
  }
  const updated = db.updateComment(existing.id, { text: text.trim().slice(0, 1000) });
  const enrichedComment = updated
    ? {
        ...updated,
        userName: user.name || user.username,
        userAvatar: user.avatar || updated.userAvatar,
      }
    : updated;
  await db.flush();
  emitSocialEvent('comment:updated', { postId: existing.postId, comment: enrichedComment });
  return res.json({ comment: enrichedComment });
});

app.delete(['/api/comments/:commentId', '/api/comments/:commentId/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const existing = db.getCommentById(req.params.commentId);
  if (!existing) return res.status(404).json({ error: 'Comment not found.' });
  const user = req.user!;
  if (existing.userId !== user.id && !isAdminRole(user.role)) {
    return res.status(403).json({ error: 'You cannot delete another user’s comment.' });
  }
  db.deleteComment(existing.id);
  await db.flush();
  const commentsCount = db.getPostComments(existing.postId, false).length;
  emitSocialEvent('comment:deleted', {
    postId: existing.postId,
    commentId: existing.id,
    commentsCount,
  });
  return res.json({ deleted: true, commentId: existing.id, commentsCount });
});

// ==========================================
// REPORTS, FOLLOWS, NOTIFICATIONS & PUBLIC CMS
// ==========================================
app.post(['/api/reports', '/api/reports/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const { targetType, targetId, reason, details } = req.body;
  if (!['post', 'comment', 'user'].includes(targetType) || !targetId || !reason) {
    return res.status(400).json({ error: 'targetType (post|comment|user), targetId, and reason are required.' });
  }

  const report = db.addReport({
    reporterId: user.id,
    reporterUsername: user.username,
    targetType,
    targetId,
    reason: String(reason).trim().slice(0, 120),
    details: typeof details === 'string' ? details.trim().slice(0, 500) : undefined,
  });

  db.notifyAdmins({
    type: 'report',
    title: `New ${targetType} report`,
    message: `@${user.username} reported a ${targetType}: ${report.reason}`,
    actorId: user.id,
    actorUsername: user.username,
    referenceId: report.id,
  });

  await db.flush();
  emitSocialEvent('admin:report_created', { report }, { adminOnly: true });
  return res.status(201).json({ report, message: 'Report submitted to moderators. Thank you.' });
});

app.post(['/api/users/:id/follow', '/api/users/:id/follow/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const param = decodeURIComponent(String(req.params.id || '').trim());
  const target = (await db.findOrFetchUserById(param)) || db.getUserByUsername(param);
  if (!target || !isUserApprovedStatus(target.status)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (target.id === user.id) {
    return res.status(400).json({ error: 'You cannot follow your own account.' });
  }
  const result = db.toggleFollow(user.id, target.id);
  if (!result) {
    return res.status(404).json({ error: 'User not found.' });
  }

  let notif: any = null;
  if (result.following) {
    notif = db.addNotification({
      userId: target.id,
      type: 'follow',
      title: 'New follower',
      message: `@${user.username} started following you`,
      actorId: user.id,
      actorUsername: user.username,
      actorAvatar: user.avatar,
      referenceId: user.id,
    });
  }

  await db.flush();
  if (notif) {
    emitSocialEvent('notification:created', { notification: notif }, { userIds: [target.id] });
  }

  emitSocialEvent('user:follow_updated', {
    targetUserId: target.id,
    followerId: user.id,
    ...result,
  });
  return res.json(result);
});

app.delete(['/api/users/:id/follow', '/api/users/:id/follow/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const param = decodeURIComponent(String(req.params.id || '').trim());
  const target = (await db.findOrFetchUserById(param)) || db.getUserByUsername(param);
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (target.id === user.id) {
    return res.status(400).json({ error: 'You cannot unfollow your own account.' });
  }
  const result = db.setFollowState(user.id, target.id, false);
  if (!result) {
    return res.status(404).json({ error: 'User not found.' });
  }
  await db.flush();
  emitSocialEvent('user:follow_updated', {
    targetUserId: target.id,
    followerId: user.id,
    ...result,
  });
  return res.json(result);
});

async function handleGetFollowList(
  req: Request,
  res: Response,
  kind: 'followers' | 'following'
) {
  const viewer = await getOptionalActiveUser(req);
  const param = decodeURIComponent(String(req.params.id || '').trim());
  const target = (await db.findOrFetchUserById(param)) || db.getUserByUsername(param);
  if (!target || (!isUserApprovedStatus(target.status) && !isAdminRole(viewer?.role || ''))) {
    return res.status(404).json({ error: 'User profile not found.' });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const limitRaw = Number(req.query.limit);
  const offsetRaw = Number(req.query.offset);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.floor(limitRaw)), 50) : 25;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0;

  const edges = db.getFollowEdges(target.id, kind);
  const hydratedRows: Array<{
    id: string;
    name: string;
    username: string;
    avatar: string;
    bio: string;
    country: string;
    isPremium: boolean;
    isFollowedByMe: boolean;
    followsMe: boolean;
    isSelf: boolean;
    followedAt: string;
  }> = [];

  for (const edge of edges) {
    const peer = db.getUserById(edge.peerId) || (await db.findOrFetchUserById(edge.peerId));
    if (!peer || !isUserApprovedStatus(peer.status)) continue;
    const subStatus = db.getUserSubscriptionStatus(peer.id);
    const viewerFollowStats = viewer ? db.getFollowStats(peer.id, viewer.id) : null;
    const peerFollowsViewer = viewer ? db.getFollowStats(viewer.id, peer.id).isFollowedByMe : false;

    hydratedRows.push({
      id: peer.id,
      name: peer.name || peer.username,
      username: peer.username,
      avatar: peer.avatar || '',
      bio: peer.bio || '',
      country: peer.country || '',
      isPremium: subStatus.isPremium,
      isFollowedByMe: Boolean(viewerFollowStats?.isFollowedByMe),
      followsMe: Boolean(peerFollowsViewer),
      isSelf: Boolean(viewer && viewer.id === peer.id),
      followedAt: edge.createdAt,
    });
  }

  const filtered = q
    ? hydratedRows.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.bio.toLowerCase().includes(q) ||
          u.country.toLowerCase().includes(q)
      )
    : hydratedRows;

  const paged = filtered.slice(offset, offset + limit);
  const targetStats = db.getFollowStats(target.id, viewer?.id);

  return res.json({
    users: paged,
    totalCount: filtered.length,
    followersCount: targetStats.followersCount,
    followingCount: targetStats.followingCount,
    hasMore: offset + paged.length < filtered.length,
    nextOffset: offset + paged.length,
  });
}

app.get(['/api/users/:id/followers', '/api/users/:id/followers/'], (req: Request, res: Response) => {
  return handleGetFollowList(req, res, 'followers');
});

app.get(['/api/users/:id/following', '/api/users/:id/following/'], (req: Request, res: Response) => {
  return handleGetFollowList(req, res, 'following');
});

app.get(['/api/users/:id/profile', '/api/users/:id/profile/'], async (req: Request, res: Response) => {
  const viewer = await getOptionalActiveUser(req);
  const param = decodeURIComponent(String(req.params.id || '').trim());
  const target =
    (await db.findOrFetchUserById(param)) ||
    db.getUserByUsername(param);
  if (!target || (!isUserApprovedStatus(target.status) && !isAdminRole(viewer?.role || ''))) {
    return res.status(404).json({ error: 'User profile not found.' });
  }
  const userPosts = db
    .getPosts()
    .filter((p) => p.author.id === target.id && p.status === 'published')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => db.enrichPost(p, viewer?.id));

  const totalLikesReceived = userPosts.reduce((sum, p) => sum + (p.likesCount ?? p.likes ?? 0), 0);

  return res.json({
    user: sanitizePublicProfileUser(target, viewer?.id, {
      postsCount: userPosts.length,
      totalLikesReceived,
    }),
    posts: userPosts,
  });
});

app.get(['/api/notifications', '/api/notifications/'], requireTokenOnly, (req: AuthenticatedRequest, res: Response) => {
  const list = db.getNotifications(req.user!.id);
  const unreadCount = list.filter((n) => !n.read).length;
  return res.json({ notifications: list, unreadCount });
});

app.post(['/api/notifications/read', '/api/notifications/read/'], requireTokenOnly, async (req: AuthenticatedRequest, res: Response) => {
  const count = db.markNotificationsRead(req.user!.id, req.body?.notificationId);
  await db.flush();
  return res.json({ markedRead: count });
});

app.get(['/api/public/cms', '/api/public/cms/'], async (req: Request, res: Response) => {
  const viewer = await getOptionalActiveUser(req);
  const categories = db.getCategories().filter((c) => c.isActive);
  const regs = db.getEventRegistrations();
  const events = db
    .getEvents()
    .filter((e) => e.isActive)
    .map((evt) => {
      const evtRegs = regs.filter((r) => r.eventId === evt.id);
      return {
        ...evt,
        registrationsCount: evtRegs.length,
        isRegistered: viewer ? evtRegs.some((r) => r.userId === viewer.id) : false,
      };
    });
  const qaItems = db.getQaItems().filter((q) => q.isActive);
  const announcements = db.getAnnouncements().filter((a) => a.isActive);

  // Compute trending hashtags from published posts
  const tagCounts = new Map<string, number>();
  for (const p of db.getPosts()) {
    if (p.status !== 'published') continue;
    for (const h of p.hashtags || []) {
      const key = h.toLowerCase();
      tagCounts.set(key, (tagCounts.get(key) || 0) + 1);
    }
  }
  const trendingHashtags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([tag, count]) => ({ tag, count }));

  return res.json({ categories, events, qaItems, announcements, trendingHashtags });
});

app.post(['/api/events/:id/register', '/api/events/:id/register/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = db.registerForEvent(req.params.id, req.user!);
    await db.flush();
    emitSocialEvent('cms:updated', { type: 'event_registration', eventId: req.params.id, count: result.count });
    return res.json(result);
  } catch (err: any) {
    return res.status(404).json({ error: err.message || 'Event not found.' });
  }
});

// ==========================================
// CULINARY KNOWLEDGE BASE FALLBACK
// ==========================================
function getKnowledgeBaseResponse(query: string): string {
  const q = query.toLowerCase();

  if (q.includes('momo') || q.includes('nepal') || q.includes('kathmandu')) {
    return `🥟 **Authentic Nepali Momo Insight**\n\nMomo is Nepal's most iconic dish, with roots traced to Newari traders along ancient trans-Himalayan trade routes.\n\n• **The Fillings**: Traditionally spiced water-buffalo (buff) or chicken, infused with finely minced onions, garlic, ginger, cilantro, and roasted *timur* (Himalayan Sichuan pepper).\n• **The Essential Dip**: Served with fiery, tangy **Golbheda ko Achar** made from charred tomatoes, roasted sesame seeds, garlic, and fresh green chilies.\n• **Varieties to Try**: *Kothey Momo* (crispy pan-fried bottoms with juicy steamed tops) or *Jhol Momo* (bathed in a steaming sesame-coriander spiced broth).`;
  }

  if (q.includes('ramen') || q.includes('noodle') || q.includes('tonkotsu') || q.includes('shoyu')) {
    return `🍜 **Japanese Ramen Exploration**\n\nRamen is a masterwork of 5 harmonious components: **Broth**, **Tare**, **Noodles**, **Aroma Oil**, and **Toppings**.\n\n• **Hakata Tonkotsu**: 18-hour rolling boil of pork marrow bones yielding a rich, collagenous, creamy white broth served with thin, firm straight noodles.\n• **Tokyo Shoyu**: Clear, fragrant chicken and dashi broth seasoned with barrel-aged soy sauce and chashu pork.\n• **Sapporo Miso**: Hearty, wok-charred miso paste with garlic, sweet corn, butter, and wavy yellow egg noodles.\n• **Kyoto Tsukemen**: Chilled ultra-thick noodles dipped bite-by-bite into an intense bonito-pork reduction.\n• **SAVORU Tip**: Roll the **Food Kuji** for budget-matched ramen picks from ¥500 to ¥1,500!`;
  }

  if (q.includes('sushi') || q.includes('sashimi') || q.includes('raw fish') || q.includes('nigiri')) {
    return `🍣 **Edomae Sushi & Dining Etiquette**\n\n• **The Secret**: It's all about the *shari* (sushi rice)—seasoned with *akazu* (red sake lees vinegar) at body temperature to match the fish.\n• **Proper Etiquette**: It is completely acceptable (and traditional) to eat nigiri with your hands! Invert the piece slightly so the fish touches your tongue first, not the rice.\n• **Top Cuts**: *Otoro* (fatty tuna belly), *Uni* (sweet sea urchin from Hokkaido), *Shime-saba* (cured mackerel), and *Anago* (simmered saltwater eel with sweet nikiri glaze).`;
  }

  if (q.includes('kuji') || q.includes('lottery') || q.includes('budget') || q.includes('game')) {
    return `🎌 **SAVORU Food Kuji (予算別フードくじ)**\n\nFood Kuji brings Japanese anime lottery excitement into daily dining decisions!\n\n1. **Select Budget**: Choose a tier like ¥500, ¥1,000, ¥1,500, ¥2,000, ¥3,000, or ¥5,000.\n2. **Draw**: Watch the 3D Kuji capsule box shake with mechanical lighting effects.\n3. **Win Tiers**: \n   - **S-Tier (Legendary)**: Kobe Beef, Truffle Tonkotsu, or A5 Wagyu Yakiniku with golden particle bursts!\n   - **A-Tier (Super Rare)**: Charcoal Unagi, Katsu Curry, or Otoro Nigiri.\n   - **B/C-Tier**: Comforting everyday classics like Gyudon and Onigiri.\n4. **Action**: Save won items to your **Meal Planner** or map them on **Explore**!`;
  }

  if (q.includes('substitute') || q.includes('substitut') || q.includes('replace') || q.includes('allergy') || q.includes('vegan') || q.includes('gluten')) {
    return `🌱 **SAVORU Culinary Substitutions Guide**\n\n• **Fish Sauce / Oyster Sauce**: Simmer dried shiitake mushrooms with kombu kelp and dark soy sauce, or use vegan mushroom oyster sauce.\n• **Mirin**: Equal parts dry white wine or sake mixed with a teaspoon of sugar or honey.\n• **Heavy Cream**: Full-fat coconut cream or soaked raw cashews blended silky smooth with water.\n• **Egg Replacer**: 3 tablespoons of Aquafaba (chickpea liquid) per egg for binding, or 1 tbsp ground flaxseed soaked in 3 tbsp warm water.\n• **Tamari / Soy Sauce**: Coconut aminos (soy-free & gluten-free) or tamari (naturally gluten-free).`;
  }

  if (q.includes('tokyo') || q.includes('osaka') || q.includes('kyoto') || q.includes('japan')) {
    return `🗾 **Japan Food Capitals: What & Where to Eat**\n\n• **Tokyo**: Tsukiji Outer Market for fresh tamagoyaki and sea urchin bowls; Shinjuku's Omoide Yokocho for charcoal yakitori skewers; Ginza for world-class sushi.\n• **Osaka**: Known as "The Nation's Kitchen" (*Kuidaore* culture—eat until you drop!). Don't miss crispy *Takoyaki* (octopus balls) in Dotonbori and *Okonomiyaki* savory cabbage pancakes.\n• **Kyoto**: Zen Buddhist vegetarian *Shojin Ryori*, multi-course seasonal *Kaiseki*, and green tea parfaits in Gion.`;
  }

  if (q.includes('biryani') || q.includes('curry') || q.includes('india') || q.includes('pakistan')) {
    return `🥘 **The Art of Authentic Biryani & Spices**\n\nBiryani is built on the *dum* cooking technique—slow-steaming fragrant aged basmati rice and marinated meat in a sealed heavy pot.\n\n• **Hyderabadi Dum Biryani**: Raw marinated meat cooked simultaneously with 70% parboiled rice, saffron milk, caramelized onions (*birista*), and fresh mint.\n• **Kolkata Style**: Known for the fragrant inclusion of spiced boiled potatoes and boiled eggs alongside tender mutton.\n• **Key Spices**: Green and black cardamom, star anise, mace (*javitri*), cloves, and fresh kewra (pandanus) water.`;
  }

  return `🍽️ **SAVORU Culinary Discovery**\n\nExploring "${query}" opens the door to amazing food traditions!\n\n• **Flavor Pairing**: Authentic culinary craft balances umami, acidity, fat, and aroma to bring out natural textures.\n• **SAVORU Feature Tip**: Use the **Explore Map** to view cultural food pins, try the **Food Kuji** for meal suggestions within your budget, or use our **Ingredient Substitution** tool for dietary adjustments.\n\nFeel free to ask for specific recipes, cooking times, regional food secrets, or dietary-friendly adaptations!`;
}

function getStrictKnowledgeBaseMatch(query: string): string | null {
  const q = query.toLowerCase();
  if (
    q.includes('momo') ||
    q.includes('ramen') ||
    q.includes('noodle') ||
    q.includes('tonkotsu') ||
    q.includes('shoyu') ||
    q.includes('sushi') ||
    q.includes('sashimi') ||
    q.includes('raw fish') ||
    q.includes('nigiri') ||
    q.includes('kuji') ||
    q.includes('lottery') ||
    q.includes('substitute') ||
    q.includes('substitut') ||
    q.includes('vegan') ||
    q.includes('gluten') ||
    q.includes('tokyo') ||
    q.includes('osaka') ||
    q.includes('kyoto') ||
    q.includes('biryani')
  ) {
    return getKnowledgeBaseResponse(query);
  }
  return null;
}

// ==========================================
// AI CHAT ENDPOINT (UNIVERSAL MULTILINGUAL + AUDITING + RATE LIMITING)
// ==========================================
app.post(['/api/ai/chat', '/api/ai/chat/'], async (req: Request, res: Response) => {
  const startTime = Date.now();
  const { message, history, bypassCooldown } = req.body || {};

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message is required.', code: 'INVALID_MESSAGE' });
  }

  const trimmedMessage = message.trim();
  if (trimmedMessage.length > 8000) {
    return res.status(400).json({
      error: 'Message is too long. Please keep each prompt under 8,000 characters.',
      code: 'MESSAGE_TOO_LONG',
    });
  }

  const activeUser = await getOptionalActiveUser(req);
  const userId = activeUser?.id || null;
  const rateKey = userId ? `user:${userId}` : `ip:${req.ip || req.socket.remoteAddress || 'anon'}`;
  const rateLimit = checkAiRateLimit(rateKey);
  if (!rateLimit.allowed) {
    res.setHeader('Retry-After', String(rateLimit.retryAfterSeconds));
    return res.status(429).json({
      error: `Too many AI requests. Please wait ${rateLimit.retryAfterSeconds} seconds before sending another message.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: rateLimit.retryAfterSeconds,
    });
  }

  if (userId) {
    const check = db.canUseFeature(userId, 'ai');
    if (!check.allowed) {
      return res.status(403).json({
        error: 'QUOTA_EXCEEDED',
        feature: 'ai',
        message: check.message,
        status: check.status,
      });
    }
  }

  const settings = db.getSettings();
  const activeModel = resolveActiveModel(settings.defaultModel);

  try {
    const result = await generateUniversalAiReply({
      message: trimmedMessage,
      history: Array.isArray(history) ? history : [],
      configuredModel: activeModel,
      adminSystemPrompt: settings.systemPrompt,
      temperature: settings.temperature,
      timeoutMs: 35000,
      bypassCooldown: Boolean(bypassCooldown),
    });

    db.addAiLog({
      userId: userId || undefined,
      promptSnippet: trimmedMessage.slice(0, 60),
      model: result.model,
      status: 'success',
      latencyMs: result.latencyMs,
      tokensUsed: result.estimatedTokens,
      estimatedCostUsd: Number((result.estimatedTokens * 0.00000015).toFixed(6)),
    });

    if (userId) {
      db.recordFeatureUse(userId, 'ai');
    }

    await db.flush();
    return res.json({
      reply: result.reply,
      model: result.model,
      sources: result.sources,
      latencyMs: result.latencyMs,
    });
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    const aiErr =
      error instanceof AiServiceError
        ? error
        : new AiServiceError(
            502,
            'AI_UPSTREAM_ERROR',
            error?.message || 'SAVORU AI encountered an error while generating a response.'
          );

    if (aiErr.code === 'AI_QUOTA_EXHAUSTED' || aiErr.code === 'AI_NOT_CONFIGURED') {
      console.warn(`[SAVORU AI] Live Gemini unavailable (${aiErr.code}); returning graceful fallback.`);
      const fallbackReply = buildAiQuotaFallbackReply(
        trimmedMessage,
        getStrictKnowledgeBaseMatch(trimmedMessage),
        aiErr.code
      );
      db.addAiLog({
        userId: userId || undefined,
        promptSnippet: trimmedMessage.slice(0, 60),
        model: `${activeModel} (fallback)`,
        status: 'error',
        latencyMs,
        tokensUsed: 0,
        estimatedCostUsd: 0,
        errorMessage: aiErr.code,
      });
      await db.flush();
      return res.json({
        reply: fallbackReply,
        model: 'savoru-offline-guide',
        sources: [],
        latencyMs,
        quotaExhausted: true,
        noticeCode: aiErr.code,
      });
    }

    console.warn('[SAVORU AI] Upstream warning:', aiErr.code, aiErr.message);

    db.addAiLog({
      userId: userId || undefined,
      promptSnippet: trimmedMessage.slice(0, 60),
      model: activeModel,
      status: 'error',
      latencyMs,
      tokensUsed: 0,
      estimatedCostUsd: 0,
      errorMessage: aiErr.rawMessage || aiErr.message,
    });

    await db.flush();
    return res.status(aiErr.statusCode).json({
      error: aiErr.message,
      code: aiErr.code,
    });
  }
});

// ==========================================
// AUTHENTICATED USER AI CONVERSATION HISTORY
// ==========================================
app.get(['/api/ai/conversations', '/api/ai/conversations/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversations = await listUserAiConversations(req.user!.id);
    return res.json({ conversations });
  } catch (err: any) {
    console.error('[SAVORU AI] Failed to load conversations:', err);
    return res.status(500).json({ error: 'Failed to load conversation history.' });
  }
});

app.put(['/api/ai/conversations/:id', '/api/ai/conversations/:id/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, messages, createdAt, updatedAt } = req.body || {};
    const saved = await upsertUserAiConversation(req.user!.id, {
      id: req.params.id,
      title: typeof title === 'string' ? title : 'New Conversation',
      messages: Array.isArray(messages) ? messages : [],
      createdAt,
      updatedAt,
    });
    return res.json({ conversation: saved });
  } catch (err: any) {
    if (err?.message === 'CONVERSATION_FORBIDDEN') {
      return res.status(403).json({ error: 'You do not have permission to update this conversation.' });
    }
    console.error('[SAVORU AI] Failed to save conversation:', err);
    return res.status(500).json({ error: 'Failed to save conversation.' });
  }
});

app.delete(['/api/ai/conversations/:id', '/api/ai/conversations/:id/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await deleteUserAiConversation(req.user!.id, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error('[SAVORU AI] Failed to delete conversation:', err);
    return res.status(500).json({ error: 'Failed to delete conversation.' });
  }
});

app.delete(['/api/ai/conversations', '/api/ai/conversations/'], requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await clearUserAiConversations(req.user!.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error('[SAVORU AI] Failed to clear conversations:', err);
    return res.status(500).json({ error: 'Failed to clear conversations.' });
  }
});

// ==========================================
// NUTRITION ESTIMATION ENDPOINT
// ==========================================
app.post(['/api/ai/nutrition', '/api/ai/nutrition/'], async (req: Request, res: Response) => {
  try {
    const { recipeData } = req.body;
    const dishName = recipeData?.dish || recipeData?.name || 'Cultural Dish';
    const description = recipeData?.description || '';

    if (aiClient && isGeminiAvailable()) {
      const prompt = `Estimate nutritional breakdown for a typical single serving of the following food:
Dish: "${dishName}"
Details: "${description}"

Respond ONLY with valid JSON in this exact structure:
{"calories": number, "protein": number, "carbs": number, "fat": number}`;

      const response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      return res.json({
        calories: Number(parsed.calories) || 450,
        protein: Number(parsed.protein) || 22,
        carbs: Number(parsed.carbs) || 50,
        fat: Number(parsed.fat) || 16,
      });
    }

    return res.json({ calories: 480, protein: 24, carbs: 52, fat: 18 });
  } catch (err) {
    if (isGeminiQuotaError(err)) markGeminiCooldown(30);
    return res.json({ calories: 490, protein: 20, carbs: 54, fat: 18 });
  }
});

// ==========================================
// GLOBAL LOCATION-BASED FOOD DISCOVERY API
// ==========================================
app.get(['/api/discover/geocode', '/api/discover/geocode/'], async (req: Request, res: Response) => {
  try {
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
      const loc = await reverseGeocodeCoords(lat, lng);
      return res.json({ location: loc });
    }
    if (q) {
      const loc = await geocodeLocationText(q);
      if (!loc) {
        return res.status(404).json({ error: `Could not find "${q}" on the world map.` });
      }
      return res.json({ location: loc });
    }
    return res.status(400).json({ error: 'Provide either lat & lng coordinates or a location query q.' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to geocode location.' });
  }
});

app.get(['/api/discover/autocomplete', '/api/discover/autocomplete/'], async (req: Request, res: Response) => {
  try {
    const input = typeof req.query.input === 'string' ? req.query.input.trim() : '';
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    if (input.length < 2) {
      return res.json({ suggestions: [] });
    }
    const suggestions = await autocompleteLocations(input, lat, lng);
    return res.json({ suggestions });
  } catch {
    return res.json({ suggestions: [] });
  }
});

app.get(['/api/discover/location', '/api/discover/location/'], async (req: Request, res: Response) => {
  try {
    const viewer = await getOptionalActiveUser(req);
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const radiusMeters = req.query.radius !== undefined ? Number(req.query.radius) : 6000;

    if ((lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) && !query) {
      return res.status(400).json({ error: 'Provide lat/lng coordinates or a destination query q.' });
    }

    const result = await discoverDestination({
      lat,
      lng,
      query,
      viewerId: viewer?.id,
      radiusMeters: Number.isFinite(radiusMeters) ? radiusMeters : 6000,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(404).json({ error: err?.message || 'Unable to load discovery data for that location.' });
  }
});

app.get(['/api/discover/place/:placeId', '/api/discover/place/:placeId/'], async (req: Request, res: Response) => {
  try {
    const placeId = String(req.params.placeId || '').trim();
    const originLat = req.query.originLat !== undefined ? Number(req.query.originLat) : undefined;
    const originLng = req.query.originLng !== undefined ? Number(req.query.originLng) : undefined;
    const detail = await getPlaceDetailById(placeId, originLat, originLng);
    if (!detail) {
      return res.status(404).json({ error: 'Place details not found or unavailable.' });
    }
    return res.json({ place: detail });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load place details.' });
  }
});

app.get(['/api/discover/food', '/api/discover/food/'], async (req: Request, res: Response) => {
  try {
    const viewer = await getOptionalActiveUser(req);
    const name = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    if (!name) {
      return res.status(400).json({ error: 'Food name is required.' });
    }
    const country = typeof req.query.country === 'string' ? req.query.country.trim() : undefined;
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : undefined;
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const data = await getFoodDetail({
      name,
      country,
      city,
      lat: Number.isFinite(lat as number) ? lat : undefined,
      lng: Number.isFinite(lng as number) ? lng : undefined,
      viewerId: viewer?.id,
    });
    return res.json(data);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load food details.' });
  }
});

app.get(['/api/discover/feed', '/api/discover/feed/'], async (req: Request, res: Response) => {
  try {
    const viewer = await getOptionalActiveUser(req);
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : undefined;
    const country = typeof req.query.country === 'string' ? req.query.country.trim() : undefined;
    const countryCode = typeof req.query.countryCode === 'string' ? req.query.countryCode.trim() : undefined;
    const tab = typeof req.query.tab === 'string' ? req.query.tab.trim() : 'near_me';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const hashtag = typeof req.query.hashtag === 'string' ? req.query.hashtag.trim() : undefined;

    const feed = await getLocationAdaptiveFeed({
      lat: Number.isFinite(lat as number) ? lat : undefined,
      lng: Number.isFinite(lng as number) ? lng : undefined,
      city,
      country,
      countryCode,
      tab,
      category,
      hashtag,
      viewerId: viewer?.id,
    });
    return res.json(feed);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load location-based feed.' });
  }
});

app.get(['/api/discover/search', '/api/discover/search/'], async (req: Request, res: Response) => {
  try {
    const viewer = await getOptionalActiveUser(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      return res.status(400).json({ error: 'Search query q is required.' });
    }
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const result = await executeGlobalSearch({
      q,
      lat: Number.isFinite(lat as number) ? lat : undefined,
      lng: Number.isFinite(lng as number) ? lng : undefined,
      viewerId: viewer?.id,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Global search failed.' });
  }
});

// Server-side Places Photo Proxy so Google Maps API keys are never exposed in client image URLs
app.get('/api/discover/photo', async (req: Request, res: Response) => {
  try {
    const rawName = typeof req.query.name === 'string' ? req.query.name.trim() : '';
    const maxWidthPx = Math.min(1600, Math.max(200, Number(req.query.maxWidthPx) || 800));

    // Strictly validate resource format places/{placeId}/photos/{photoId}
    if (!/^places\/[^/]+\/photos\/[^/]+$/.test(rawName)) {
      return res.status(400).json({ error: 'Invalid photo resource name.' });
    }

    const mapsKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
    if (!mapsKey) {
      return res.status(503).json({ error: 'Maps photo service unavailable.' });
    }

    const mediaUrl = `https://places.googleapis.com/v1/${rawName}/media?maxWidthPx=${maxWidthPx}`;
    const upstream = await fetch(mediaUrl, {
      headers: {
        'X-Goog-Api-Key': mapsKey,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).end();
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const arrayBuf = await upstream.arrayBuffer();
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    return res.send(Buffer.from(arrayBuf));
  } catch {
    return res.status(502).end();
  }
});

// ==========================================
// WORLDWIDE LANGUAGE REGISTRY & ON-DEMAND TRANSLATION API
// ==========================================
app.get(['/api/languages', '/api/languages/'], (req: Request, res: Response) => {
  const query = typeof req.query.q === 'string' ? req.query.q : undefined;
  const customTag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
  const catalog = getWorldwideLanguageCatalog({ query, customTag });
  return res.json(catalog);
});

app.post(['/api/translate', '/api/translate/'], async (req: Request, res: Response) => {
  try {
    const { text, texts, targetLang, sourceLang } = req.body || {};
    const target = typeof targetLang === 'string' ? targetLang.trim() : '';
    if (!target || !isValidWorldwideLanguageCode(target)) {
      return res.status(400).json({ error: 'A valid BCP 47 targetLang is required.' });
    }

    const inputList: string[] = Array.isArray(texts)
      ? texts.map((x: unknown) => String(x || ''))
      : typeof text === 'string'
      ? [text]
      : [];

    if (inputList.length === 0) {
      return res.status(400).json({ error: 'Provide text or texts array to translate.' });
    }

    const result = await translateTexts({
      texts: inputList,
      targetLang: target,
      sourceLang: typeof sourceLang === 'string' ? sourceLang : 'auto',
    });

    const first = result.translations[0];
    return res.json({
      targetLang: result.targetLang,
      translatedText: first?.translated ?? '',
      detectedSourceLang: first?.detectedSourceLang ?? 'auto',
      cached: Boolean(first?.cached),
      translations: result.translations,
    });
  } catch (err: any) {
    console.error('[POST /api/translate] Error:', err);
    return res.status(500).json({ error: err?.message || 'Translation failed.' });
  }
});

// ==========================================
// SERVER BOOTSTRAP WITH HTTP + WS + VITE
// ==========================================
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (!isProd) {
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  }

  const httpServer = http.createServer(app);
  initRealtime(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SAVORU Core, Realtime WS & Admin Server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    closeRealtime();
    httpServer.close();
    if (viteServer) {
      await viteServer.close().catch(() => {});
    }
    process.exit(0);
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('Failed to start SAVORU server:', err);
  process.exit(1);
});
