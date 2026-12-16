import { and, asc, eq, or, sql } from 'drizzle-orm';
import { pgDb, isCloudSqlConfigured } from '../src/db/index.ts';
import * as schema from '../src/db/schema.ts';
import type {
  AILogEntry,
  AnnouncementItem,
  AppSettings,
  AuditLogEntry,
  CategoryItem,
  ContentReport,
  DatabaseSchema,
  EventItem,
  EventRegistration,
  KujiPrizeConfig,
  MealPlanEntry,
  MealPlanRecord,
  MediaAttachment,
  MediaFileRecord,
  NotificationItem,
  PaymentTransaction,
  PointReservation,
  PointTransaction,
  PostComment,
  PostItem,
  PostLike,
  QaItem,
  User,
  UserFollow,
  UserRole,
  UserStatus,
} from './store.ts';
import { isUserApprovedStatus } from './store.ts';

function toUserRow(u: User) {
  return {
    id: u.id,
    firebaseUid: u.firebaseUid || null,
    name: u.name || u.username,
    username: u.username,
    email: u.email,
    passwordHash: u.passwordHash,
    salt: u.salt,
    role: u.role,
    status: u.status,
    isApproved: typeof u.isApproved === 'boolean' ? u.isApproved : isUserApprovedStatus(u.status),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt ?? null,
    avatar: u.avatar || '',
    coverPhoto: u.coverPhoto ?? '',
    bio: u.bio ?? '',
    country: u.country ?? '',
    city: u.city ?? '',
    locationRegion: u.locationRegion ?? '',
    locationCountryCode: u.locationCountryCode ?? '',
    locationFlag: u.locationFlag ?? '',
    locationLat: typeof u.locationLat === 'number' && Number.isFinite(u.locationLat) ? u.locationLat : null,
    locationLng: typeof u.locationLng === 'number' && Number.isFinite(u.locationLng) ? u.locationLng : null,
    locationSource: u.locationSource ?? '',
    preferredLanguage: u.preferredLanguage || 'en',
    approvedBy: u.approvedBy ?? null,
    approvedAt: u.approvedAt ?? null,
    rejectionReason: u.rejectionReason ?? null,
    resetCodeHash: u.resetCodeHash ?? null,
    resetCodeExpiresAt: u.resetCodeExpiresAt ?? null,
    rewardPoints: Math.max(0, Math.floor(u.rewardPoints || 0)),
    reservedPoints: Math.max(0, Math.floor(u.reservedPoints || 0)),
    rewardedPostIds: Array.isArray(u.rewardedPostIds) ? u.rewardedPostIds : [],
    subscription: (u.subscription || {}) as Record<string, any>,
    usage: (u.usage || {}) as Record<string, any>,
    deletedAt: u.deletedAt ?? null,
    deletedBy: u.deletedBy ?? null,
    preDeleteStatus: u.preDeleteStatus ?? null,
  };
}

function fromUserRow(row: typeof schema.users.$inferSelect): User {
  const resolvedRole = (row.role as UserRole) || 'user';
  const resolvedStatus: UserStatus =
    row.status === 'pending' ? 'approved' : ((row.status as UserStatus) || 'approved');
  const isAdmin = resolvedRole === 'admin' || resolvedRole === 'super_admin';

  return {
    id: row.id,
    firebaseUid: row.firebaseUid || undefined,
    name: row.name || row.username,
    username: row.username,
    email: row.email,
    passwordHash: row.passwordHash,
    salt: row.salt,
    role: resolvedRole,
    status: resolvedStatus,
    isApproved: isUserApprovedStatus(resolvedStatus),
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
    avatar: row.avatar || '',
    coverPhoto: row.coverPhoto || '',
    bio: row.bio || '',
    country: row.country || '',
    city: row.city || '',
    locationRegion: row.locationRegion || '',
    locationCountryCode: row.locationCountryCode || '',
    locationFlag: row.locationFlag || '',
    locationLat: typeof row.locationLat === 'number' ? row.locationLat : null,
    locationLng: typeof row.locationLng === 'number' ? row.locationLng : null,
    locationSource:
      row.locationSource === 'manual' || row.locationSource === 'gps'
        ? row.locationSource
        : '',
    preferredLanguage: row.preferredLanguage || 'en',
    approvedBy: row.approvedBy || undefined,
    approvedAt: row.approvedAt || undefined,
    rejectionReason: row.rejectionReason || undefined,
    resetCodeHash: row.resetCodeHash || undefined,
    resetCodeExpiresAt: row.resetCodeExpiresAt || undefined,
    rewardPoints: Math.max(0, Math.floor(row.rewardPoints || 0)),
    reservedPoints: Math.max(0, Math.floor(row.reservedPoints || 0)),
    rewardedPostIds: Array.isArray(row.rewardedPostIds) ? row.rewardedPostIds : [],
    subscription:
      row.subscription && Object.keys(row.subscription).length > 0
        ? (row.subscription as any)
        : {
            tier: isAdmin ? 'premium' : 'free',
            plan: isAdmin ? 'lifetime' : null,
            status: 'active',
            startedAt: row.createdAt,
            expiresAt: null,
          },
    usage:
      row.usage && Object.keys(row.usage).length > 0
        ? (row.usage as any)
        : {
            kujiUses: 0,
            aiUses: 0,
            plannerUses: 0,
            monthlyPostCounts: {},
          },
    deletedAt: row.deletedAt || undefined,
    deletedBy: row.deletedBy || undefined,
    preDeleteStatus: (row.preDeleteStatus as UserStatus) || undefined,
  };
}

function toPostRow(p: PostItem) {
  return {
    id: p.id,
    authorId: p.author.id,
    author: p.author,
    dish: p.dish,
    image: p.image,
    videoUrl: p.videoUrl ?? null,
    media: Array.isArray(p.media) ? p.media : [],
    hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
    description: p.description,
    location: p.location || '',
    locationCountry: p.locationCountry || '',
    locationCity: p.locationCity || '',
    locationLat: typeof p.locationLat === 'number' && Number.isFinite(p.locationLat) ? p.locationLat : null,
    locationLng: typeof p.locationLng === 'number' && Number.isFinite(p.locationLng) ? p.locationLng : null,
    likes: Math.max(0, Math.floor(p.likes || 0)),
    sharesCount: Math.max(0, Math.floor(p.sharesCount || 0)),
    category: p.category || 'Traditional',
    status: p.status || 'published',
    isFeatured: Boolean(p.isFeatured),
    isSponsored: Boolean(p.isSponsored),
    repostOf: p.repostOf ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt ?? null,
    deletedAt: p.deletedAt ?? null,
    deletedBy: p.deletedBy ?? null,
    deletedScope: p.deletedScope ?? null,
    preDeleteStatus: p.preDeleteStatus ?? null,
  };
}

function toPostMediaRows(p: PostItem) {
  const rawList: MediaAttachment[] =
    Array.isArray(p.media) && p.media.length > 0
      ? p.media
      : p.videoUrl
      ? [{ id: `pm-${p.id}-0`, url: p.videoUrl, mediaType: 'video' }]
      : p.image
      ? [{ id: `pm-${p.id}-0`, url: p.image, mediaType: 'image' }]
      : [];

  const seenIds = new Set<string>();
  return rawList
    .filter((m) => m && typeof m.url === 'string' && m.url.trim())
    .map((m, idx) => {
      let mediaId = (m.id && String(m.id).trim()) || `pm-${p.id}-${idx}`;
      if (seenIds.has(mediaId)) {
        mediaId = `${mediaId}-${idx}`;
      }
      seenIds.add(mediaId);
      return {
        id: mediaId,
        postId: p.id,
        url: m.url.trim(),
        thumbnailUrl: m.thumbnailUrl ?? null,
        mediaType: m.mediaType === 'video' ? 'video' : 'image',
        caption: typeof m.caption === 'string' ? m.caption : '',
        displayOrder: idx,
        mimeType: m.mimeType ?? null,
        size: typeof m.size === 'number' ? m.size : null,
        name: m.name ?? null,
        createdAt: m.createdAt || p.createdAt,
      };
    });
}

function fromPostMediaRow(row: typeof schema.postMedia.$inferSelect): MediaAttachment {
  return {
    id: row.id,
    postId: row.postId,
    url: row.url,
    thumbnailUrl: row.thumbnailUrl || undefined,
    mediaType: row.mediaType === 'video' ? 'video' : 'image',
    caption: row.caption || '',
    displayOrder: row.displayOrder,
    createdAt: row.createdAt,
    mimeType: row.mimeType || undefined,
    size: typeof row.size === 'number' ? row.size : undefined,
    name: row.name || undefined,
  };
}

function fromPostRow(row: typeof schema.posts.$inferSelect): PostItem {
  return {
    id: row.id,
    author: row.author,
    dish: row.dish,
    image: row.image,
    videoUrl: row.videoUrl || undefined,
    media: Array.isArray(row.media) ? row.media : [],
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    description: row.description,
    location: row.location,
    locationCountry: row.locationCountry || undefined,
    locationCity: row.locationCity || undefined,
    locationLat: typeof row.locationLat === 'number' ? row.locationLat : undefined,
    locationLng: typeof row.locationLng === 'number' ? row.locationLng : undefined,
    likes: row.likes,
    sharesCount: row.sharesCount,
    category: row.category,
    status: (row.status as PostItem['status']) || 'published',
    isFeatured: row.isFeatured,
    isSponsored: row.isSponsored,
    repostOf: row.repostOf || undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt || undefined,
    deletedAt: row.deletedAt || undefined,
    deletedBy: row.deletedBy || undefined,
    deletedScope: (row.deletedScope as PostItem['deletedScope']) || undefined,
    preDeleteStatus: (row.preDeleteStatus as PostItem['status']) || undefined,
  };
}

class PgPersistenceManager {
  private writeQueue: Promise<void> = Promise.resolve();

  public enqueue(label: string, fn: () => Promise<void>): void {
    if (!isCloudSqlConfigured()) return;
    this.writeQueue = this.writeQueue
      .then(fn)
      .catch((err) => {
        console.error(`[CloudSQL] Write failed (${label}):`, err);
      });
  }

  public async flush(): Promise<void> {
    if (!isCloudSqlConfigured()) return;
    await this.writeQueue;
  }

  public async loadOrBootstrap(
    getSeedData: () => DatabaseSchema,
    defaultSettings: AppSettings
  ): Promise<DatabaseSchema | null> {
    if (!isCloudSqlConfigured()) {
      return null;
    }

    try {
      const existingUsers = await pgDb.select().from(schema.users);

      if (existingUsers.length === 0) {
        // Fresh Cloud SQL instance: seed non-destructively (imports existing local JSON if present)
        const seed = getSeedData();
        await this.seedIfEmpty(seed);
        return seed;
      }

      // Existing production/persistent database: NEVER reset or overwrite existing records!
      const [
        postsRows,
        postMediaRows,
        likesRows,
        commentsRows,
        followsRows,
        notifRows,
        reportsRows,
        mediaRows,
        categoriesRows,
        eventsRows,
        eventRegsRows,
        qaRows,
        annRows,
        kujiRows,
        aiLogRows,
        auditLogRows,
        paymentRows,
        pointTxRows,
        pointResRows,
        settingsRows,
        migrationsRows,
        mealPlanRows,
      ] = await Promise.all([
        pgDb.select().from(schema.posts),
        pgDb.select().from(schema.postMedia).orderBy(asc(schema.postMedia.displayOrder)),
        pgDb.select().from(schema.postLikes),
        pgDb.select().from(schema.postComments),
        pgDb.select().from(schema.userFollows),
        pgDb.select().from(schema.notifications),
        pgDb.select().from(schema.reports),
        pgDb.select({
          id: schema.mediaFiles.id,
          uploaderId: schema.mediaFiles.uploaderId,
          filename: schema.mediaFiles.filename,
          originalName: schema.mediaFiles.originalName,
          mediaType: schema.mediaFiles.mediaType,
          mimeType: schema.mediaFiles.mimeType,
          size: schema.mediaFiles.size,
          url: schema.mediaFiles.url,
          thumbnailUrl: schema.mediaFiles.thumbnailUrl,
          storageProvider: schema.mediaFiles.storageProvider,
          createdAt: schema.mediaFiles.createdAt,
        }).from(schema.mediaFiles),
        pgDb.select().from(schema.categories),
        pgDb.select().from(schema.events),
        pgDb.select().from(schema.eventRegistrations),
        pgDb.select().from(schema.qaItems),
        pgDb.select().from(schema.announcements),
        pgDb.select().from(schema.kujiPrizes),
        pgDb.select().from(schema.aiLogs),
        pgDb.select().from(schema.auditLogs),
        pgDb.select().from(schema.payments),
        pgDb.select().from(schema.pointTransactions),
        pgDb.select().from(schema.pointReservations),
        pgDb.select().from(schema.appSettings),
        pgDb.select().from(schema.schemaMigrations),
        pgDb.select().from(schema.mealPlans),
      ]);

      // Safe non-destructive migration: promote any legacy pending users without touching other fields
      const pendingUsers = existingUsers.filter((u) => u.status === 'pending');
      if (pendingUsers.length > 0) {
        const now = new Date().toISOString();
        for (const pu of pendingUsers) {
          await pgDb
            .update(schema.users)
            .set({
              status: 'approved',
              isApproved: true,
              approvedBy: pu.approvedBy || 'auto-migration',
              approvedAt: pu.approvedAt || now,
            })
            .where(eq(schema.users.id, pu.id));
        }
      }

      // Record non-destructive migration markers idempotently
      const appliedVersions = new Set(migrationsRows.map((m) => m.version));
      if (!appliedVersions.has('v1-initial-bootstrap')) {
        await pgDb
          .insert(schema.schemaMigrations)
          .values({
            version: 'v1-initial-bootstrap',
            description: 'Initial Cloud SQL schema bootstrap preserving existing accounts.',
            appliedAt: new Date().toISOString(),
          })
          .onConflictDoNothing();
      }
      if (!appliedVersions.has('v2-auto-approve-pending')) {
        await pgDb
          .insert(schema.schemaMigrations)
          .values({
            version: 'v2-auto-approve-pending',
            description: 'Non-destructive migration promoting pending accounts to approved.',
            appliedAt: new Date().toISOString(),
          })
          .onConflictDoNothing();
      }

      const rawSettings = settingsRows.find((s) => s.key === 'global')?.value as
        | Partial<AppSettings>
        | undefined;
      const mergedSettings: AppSettings = {
        ...defaultSettings,
        ...(rawSettings || {}),
        requireRegistrationApproval: false,
        featureFlags: {
          ...defaultSettings.featureFlags,
          ...(rawSettings?.featureFlags || {}),
        },
      };

      const users = existingUsers.map(fromUserRow);
      const mediaByPostId = new Map<string, MediaAttachment[]>();
      for (const pmRow of postMediaRows) {
        const list = mediaByPostId.get(pmRow.postId) || [];
        list.push(fromPostMediaRow(pmRow));
        mediaByPostId.set(pmRow.postId, list);
      }

      const posts = postsRows
        .map((row) => {
          const parsedPost = fromPostRow(row);
          const relationalMedia = mediaByPostId.get(parsedPost.id);
          if (relationalMedia && relationalMedia.length > 0) {
            parsedPost.media = relationalMedia.sort(
              (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
            );
          }
          return parsedPost;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      // Non-destructively backfill post_media rows for any legacy posts lacking relational media records
      if (!appliedVersions.has('v3-post-media-backfill')) {
        const backfillRows = posts
          .filter((p) => !mediaByPostId.has(p.id))
          .flatMap((p) => toPostMediaRows(p));
        if (backfillRows.length > 0) {
          await pgDb
            .insert(schema.postMedia)
            .values(backfillRows)
            .onConflictDoNothing();
        }
        await pgDb
          .insert(schema.schemaMigrations)
          .values({
            version: 'v3-post-media-backfill',
            description: 'Non-destructive backfill of relational post_media items for existing posts.',
            appliedAt: new Date().toISOString(),
          })
          .onConflictDoNothing();
      }

      // Deduplicate likes safely by (userId, postId)
      const validPostIds = new Set(posts.map((p) => p.id));
      const seenLikes = new Set<string>();
      const likes: PostLike[] = [];
      for (const l of likesRows) {
        if (!validPostIds.has(l.postId)) continue;
        const key = `${l.userId}::${l.postId}`;
        if (seenLikes.has(key)) continue;
        seenLikes.add(key);
        likes.push({
          id: l.id,
          postId: l.postId,
          userId: l.userId,
          username: l.username,
          avatar: l.avatar,
          createdAt: l.createdAt,
        });
      }

      return {
        users,
        posts,
        likes,
        comments: commentsRows.map((c) => ({
          id: c.id,
          postId: c.postId,
          userId: c.userId,
          username: c.username,
          userAvatar: c.userAvatar,
          parentId: c.parentId,
          text: c.text,
          status: (c.status as PostComment['status']) || 'visible',
          createdAt: c.createdAt,
          updatedAt: c.updatedAt || undefined,
        })),
        follows: followsRows.map((f) => ({
          id: f.id,
          followerId: f.followerId,
          followingId: f.followingId,
          createdAt: f.createdAt,
        })),
        notifications: notifRows
          .map((n) => ({
            id: n.id,
            userId: n.userId,
            actorId: n.actorId || undefined,
            actorUsername: n.actorUsername || undefined,
            actorAvatar: n.actorAvatar || undefined,
            type: n.type as NotificationItem['type'],
            title: n.title || undefined,
            targetId: n.targetId || undefined,
            referenceId: n.referenceId || undefined,
            message: n.message,
            read: n.read,
            createdAt: n.createdAt,
          }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        reports: reportsRows.map((r) => ({
          id: r.id,
          targetType: r.targetType as ContentReport['targetType'],
          targetId: r.targetId,
          reporterId: r.reporterId,
          reporterUsername: r.reporterUsername,
          reason: r.reason,
          details: r.details || undefined,
          status: (r.status as ContentReport['status']) || 'open',
          resolvedBy: r.resolvedBy || undefined,
          resolutionNote: r.resolutionNote || undefined,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt || undefined,
        })),
        mediaFiles: mediaRows.map((m) => ({
          id: m.id,
          uploaderId: m.uploaderId,
          filename: m.filename,
          originalName: m.originalName,
          mediaType: (m.mediaType as MediaFileRecord['mediaType']) || 'image',
          mimeType: m.mimeType || undefined,
          size: m.size || undefined,
          url: m.url,
          thumbnailUrl: m.thumbnailUrl || undefined,
          storageProvider: (m.storageProvider as MediaFileRecord['storageProvider']) || 'local',
          createdAt: m.createdAt,
        })),
        categories: categoriesRows.map((c) => ({
          id: c.id,
          name: c.name,
          jpName: c.jpName || undefined,
          icon: c.icon,
          isActive: c.isActive,
          order: c.order,
        })),
        events: eventsRows.map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          location: e.location,
          date: e.date,
          category: e.category,
          image: e.image || undefined,
          capacity: e.capacity || undefined,
          isFeatured: e.isFeatured,
          isActive: e.isActive,
          createdAt: e.createdAt,
        })),
        eventRegistrations: eventRegsRows.map((r) => ({
          id: r.id,
          eventId: r.eventId,
          userId: r.userId,
          username: r.username,
          email: r.email,
          createdAt: r.createdAt,
        })),
        qaItems: qaRows.map((q) => ({
          id: q.id,
          question: q.question,
          answer: q.answer,
          category: q.category,
          isActive: q.isActive,
          order: q.order,
          createdAt: q.createdAt,
        })),
        announcements: annRows.map((a) => ({
          id: a.id,
          title: a.title,
          message: a.message,
          type: (a.type as AnnouncementItem['type']) || 'info',
          linkUrl: a.linkUrl || undefined,
          isActive: a.isActive,
          createdAt: a.createdAt,
        })),
        kujiPrizes: kujiRows.map((k) => ({
          id: k.id,
          budgetTier: k.budgetTier,
          name: k.name,
          jpName: k.jpName,
          rarity: k.rarity as KujiPrizeConfig['rarity'],
          price: k.price,
          count: k.count,
          emoji: k.emoji,
          image: k.image || '',
          category: k.category || 'Japanese',
          description: k.description,
          weight: k.weight,
          isActive: k.isActive,
          createdAt: k.createdAt || undefined,
          updatedAt: k.updatedAt || undefined,
        })),
        aiLogs: aiLogRows
          .map((l) => ({
            id: l.id,
            timestamp: l.timestamp,
            userId: l.userId || undefined,
            promptSnippet: l.promptSnippet,
            model: l.model,
            status: (l.status as AILogEntry['status']) || 'success',
            latencyMs: l.latencyMs,
            tokensUsed: l.tokensUsed,
            estimatedCostUsd: l.estimatedCostUsd,
            errorMessage: l.errorMessage || undefined,
          }))
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
        auditLogs: auditLogRows
          .map((a) => ({
            id: a.id,
            timestamp: a.timestamp,
            adminId: a.adminId,
            adminUsername: a.adminUsername,
            action: a.action,
            targetType: a.targetType as AuditLogEntry['targetType'],
            targetId: a.targetId || undefined,
            details: a.details,
            ipAddress: a.ipAddress || undefined,
          }))
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
        payments: paymentRows
          .map((p) => ({
            id: p.id,
            userId: p.userId,
            userEmail: p.userEmail,
            username: p.username,
            amount: p.amount,
            currency: p.currency,
            plan: p.plan as PaymentTransaction['plan'],
            provider: p.provider,
            paymentMethod: p.paymentMethod || undefined,
            status: p.status as PaymentTransaction['status'],
            createdAt: p.createdAt,
            refundedAt: p.refundedAt || undefined,
            refundReason: p.refundReason || undefined,
            refundedBy: p.refundedBy || undefined,
            originalPriceJpy: p.originalPriceJpy ?? undefined,
            discountAmountJpy: p.discountAmountJpy ?? undefined,
            pointsRedeemed: p.pointsRedeemed ?? undefined,
            pointsDiscountJpy: p.pointsDiscountJpy ?? undefined,
            checkoutSessionId: p.checkoutSessionId || undefined,
            reservationId: p.reservationId || undefined,
            receiptUrl: p.receiptUrl || undefined,
            stripePaymentIntentId: p.stripePaymentIntentId || undefined,
            metadata: p.metadata || undefined,
          }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        pointTransactions: pointTxRows
          .map((t) => ({
            id: t.id,
            userId: t.userId,
            type: t.type as PointTransaction['type'],
            amount: t.amount,
            yenValue: t.yenValue,
            balanceAfter: t.balanceAfter,
            reservedAfter: t.reservedAfter,
            referenceId: t.referenceId,
            description: t.description,
            createdAt: t.createdAt,
          }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        pointReservations: pointResRows.map((r) => ({
          id: r.id,
          userId: r.userId,
          plan: r.plan as PointReservation['plan'],
          pointsReserved: r.pointsReserved,
          originalPriceJpy: r.originalPriceJpy,
          discountAmountJpy: r.discountAmountJpy,
          discountedPriceJpy: r.discountedPriceJpy,
          remainingAmountJpy: r.remainingAmountJpy,
          paymentMethod: r.paymentMethod as PointReservation['paymentMethod'],
          checkoutSessionId: r.checkoutSessionId || undefined,
          status: r.status as PointReservation['status'],
          releaseReason: (r.releaseReason as PointReservation['releaseReason']) || undefined,
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
          resolvedAt: r.resolvedAt || undefined,
        })),
        mealPlans: mealPlanRows.map((mp) => ({
          id: mp.id,
          userId: mp.userId,
          weekStartDate: mp.weekStartDate,
          weekEndDate: mp.weekEndDate,
          timezone: mp.timezone || 'Asia/Tokyo',
          schedule: (mp.schedule || {}) as Record<string, MealPlanEntry[]>,
          createdAt: mp.createdAt,
          updatedAt: mp.updatedAt,
        })),
        settings: mergedSettings,
      };
    } catch (error) {
      console.error('[CloudSQL] Failed to load persistent database:', error);
      throw new Error('Failed to load persistent database state.', { cause: error });
    }
  }

  private async seedIfEmpty(seed: DatabaseSchema): Promise<void> {
    try {
      if (seed.users.length > 0) {
        await pgDb
          .insert(schema.users)
          .values(seed.users.map(toUserRow))
          .onConflictDoNothing();
      }
      if (seed.posts.length > 0) {
        await pgDb
          .insert(schema.posts)
          .values(seed.posts.map(toPostRow))
          .onConflictDoNothing();
        const seedMediaRows = seed.posts.flatMap((p) => toPostMediaRows(p));
        if (seedMediaRows.length > 0) {
          await pgDb
            .insert(schema.postMedia)
            .values(seedMediaRows)
            .onConflictDoNothing();
        }
      }
      if (seed.likes.length > 0) {
        await pgDb
          .insert(schema.postLikes)
          .values(seed.likes)
          .onConflictDoNothing();
      }
      if (seed.comments.length > 0) {
        await pgDb
          .insert(schema.postComments)
          .values(
            seed.comments.map((c) => ({
              id: c.id,
              postId: c.postId,
              userId: c.userId,
              username: c.username,
              userAvatar: c.userAvatar,
              parentId: c.parentId ?? null,
              text: c.text,
              status: c.status,
              createdAt: c.createdAt,
              updatedAt: c.updatedAt ?? null,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.follows.length > 0) {
        await pgDb.insert(schema.userFollows).values(seed.follows).onConflictDoNothing();
      }
      if (seed.categories.length > 0) {
        await pgDb
          .insert(schema.categories)
          .values(
            seed.categories.map((c) => ({
              id: c.id,
              name: c.name,
              jpName: c.jpName ?? null,
              icon: c.icon,
              isActive: c.isActive,
              order: c.order,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.events.length > 0) {
        await pgDb
          .insert(schema.events)
          .values(
            seed.events.map((e) => ({
              id: e.id,
              title: e.title,
              description: e.description,
              location: e.location,
              date: e.date,
              category: e.category,
              image: e.image ?? null,
              capacity: e.capacity ?? null,
              isFeatured: Boolean(e.isFeatured),
              isActive: e.isActive,
              createdAt: e.createdAt,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.qaItems.length > 0) {
        await pgDb.insert(schema.qaItems).values(seed.qaItems).onConflictDoNothing();
      }
      if (seed.announcements.length > 0) {
        await pgDb
          .insert(schema.announcements)
          .values(
            seed.announcements.map((a) => ({
              id: a.id,
              title: a.title,
              message: a.message,
              type: a.type,
              linkUrl: a.linkUrl ?? null,
              isActive: a.isActive,
              createdAt: a.createdAt,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.kujiPrizes.length > 0) {
        await pgDb
          .insert(schema.kujiPrizes)
          .values(
            seed.kujiPrizes.map((k) => ({
              ...k,
              image: k.image ?? '',
              category: k.category ?? 'Japanese',
              createdAt: k.createdAt ?? null,
              updatedAt: k.updatedAt ?? null,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.aiLogs.length > 0) {
        await pgDb
          .insert(schema.aiLogs)
          .values(
            seed.aiLogs.map((l) => ({
              ...l,
              userId: l.userId ?? null,
              errorMessage: l.errorMessage ?? null,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.auditLogs.length > 0) {
        await pgDb
          .insert(schema.auditLogs)
          .values(
            seed.auditLogs.map((a) => ({
              ...a,
              targetId: a.targetId ?? null,
              ipAddress: a.ipAddress ?? null,
            }))
          )
          .onConflictDoNothing();
      }
      if (seed.payments.length > 0) {
        await pgDb.insert(schema.payments).values(seed.payments as any).onConflictDoNothing();
      }
      if (seed.pointTransactions.length > 0) {
        await pgDb
          .insert(schema.pointTransactions)
          .values(seed.pointTransactions)
          .onConflictDoNothing();
      }
      if (seed.pointReservations.length > 0) {
        await pgDb
          .insert(schema.pointReservations)
          .values(seed.pointReservations as any)
          .onConflictDoNothing();
      }
      if (seed.mealPlans && seed.mealPlans.length > 0) {
        await pgDb
          .insert(schema.mealPlans)
          .values(seed.mealPlans as any)
          .onConflictDoNothing();
      }

      await pgDb
        .insert(schema.appSettings)
        .values({
          key: 'global',
          value: seed.settings as unknown as Record<string, any>,
          updatedAt: new Date().toISOString(),
        })
        .onConflictDoNothing();

      const now = new Date().toISOString();
      await pgDb
        .insert(schema.schemaMigrations)
        .values([
          {
            version: 'v1-initial-bootstrap',
            description: 'Initial Cloud SQL seed/import without overwriting existing rows.',
            appliedAt: now,
          },
          {
            version: 'v2-auto-approve-pending',
            description: 'Automatic account approval enabled across platform.',
            appliedAt: now,
          },
        ])
        .onConflictDoNothing();
    } catch (error) {
      console.error('[CloudSQL] Initial seed failed:', error);
      throw new Error('Failed to initialize database seed.', { cause: error });
    }
  }

  public async fetchUserById(id: string): Promise<User | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const rows = await pgDb.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
      return rows[0] ? fromUserRow(rows[0]) : null;
    } catch (error) {
      console.error('[CloudSQL] fetchUserById error:', error);
      return null;
    }
  }

  public async fetchUserByEmailOrUsername(identifier: string): Promise<User | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const clean = identifier.toLowerCase().trim();
      const rows = await pgDb
        .select()
        .from(schema.users)
        .where(
          or(
            sql`lower(${schema.users.email}) = ${clean}`,
            sql`lower(${schema.users.username}) = ${clean}`
          )
        )
        .limit(1);
      return rows[0] ? fromUserRow(rows[0]) : null;
    } catch (error) {
      console.error('[CloudSQL] fetchUserByEmailOrUsername error:', error);
      return null;
    }
  }

  public async fetchUserByFirebaseUid(uid: string): Promise<User | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const rows = await pgDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.firebaseUid, uid))
        .limit(1);
      return rows[0] ? fromUserRow(rows[0]) : null;
    } catch (error) {
      console.error('[CloudSQL] fetchUserByFirebaseUid error:', error);
      return null;
    }
  }

  public async fetchMediaBinaryByFilename(
    filename: string
  ): Promise<{ mimeType: string; buffer: Buffer } | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const rows = await pgDb
        .select({
          mimeType: schema.mediaFiles.mimeType,
          binaryData: schema.mediaFiles.binaryData,
        })
        .from(schema.mediaFiles)
        .where(eq(schema.mediaFiles.filename, filename))
        .limit(1);
      if (!rows[0]?.binaryData) return null;
      return {
        mimeType: rows[0].mimeType || 'application/octet-stream',
        buffer: Buffer.from(rows[0].binaryData, 'base64'),
      };
    } catch (error) {
      console.error('[CloudSQL] fetchMediaBinaryByFilename error:', error);
      return null;
    }
  }

  // Targeted write operations queued onto writeQueue
  public persistUser(user: User): void {
    const row = toUserRow(user);
    this.enqueue(`upsertUser:${user.id}`, async () => {
      await pgDb
        .insert(schema.users)
        .values(row)
        .onConflictDoUpdate({
          target: schema.users.id,
          set: row,
        });
    });
  }

  public removeUser(id: string): void {
    this.enqueue(`deleteUser:${id}`, async () => {
      const userPosts = await pgDb
        .select({ id: schema.posts.id })
        .from(schema.posts)
        .where(eq(schema.posts.authorId, id));
      for (const up of userPosts) {
        await pgDb.delete(schema.postMedia).where(eq(schema.postMedia.postId, up.id));
        await pgDb.delete(schema.postLikes).where(eq(schema.postLikes.postId, up.id));
        await pgDb.delete(schema.postComments).where(eq(schema.postComments.postId, up.id));
      }
      await pgDb.delete(schema.posts).where(eq(schema.posts.authorId, id));
      await pgDb.delete(schema.postLikes).where(eq(schema.postLikes.userId, id));
      await pgDb.delete(schema.postComments).where(eq(schema.postComments.userId, id));
      await pgDb
        .delete(schema.userFollows)
        .where(or(eq(schema.userFollows.followerId, id), eq(schema.userFollows.followingId, id)));
      await pgDb.delete(schema.notifications).where(eq(schema.notifications.userId, id));
      await pgDb.delete(schema.eventRegistrations).where(eq(schema.eventRegistrations.userId, id));
      await pgDb.delete(schema.mealPlans).where(eq(schema.mealPlans.userId, id));
      await pgDb.delete(schema.aiConversations).where(eq(schema.aiConversations.userId, id));
      await pgDb.delete(schema.users).where(eq(schema.users.id, id));
    });
  }

  public persistPost(post: PostItem): void {
    const row = toPostRow(post);
    const mediaRows = toPostMediaRows(post);
    this.enqueue(`upsertPost:${post.id}`, async () => {
      await pgDb.transaction(async (tx) => {
        await tx
          .insert(schema.posts)
          .values(row)
          .onConflictDoUpdate({
            target: schema.posts.id,
            set: row,
          });
        await tx.delete(schema.postMedia).where(eq(schema.postMedia.postId, post.id));
        if (mediaRows.length > 0) {
          await tx.insert(schema.postMedia).values(mediaRows);
        }
      });
    });
  }

  public removePost(id: string): void {
    this.enqueue(`deletePost:${id}`, async () => {
      await pgDb.delete(schema.postMedia).where(eq(schema.postMedia.postId, id));
      await pgDb.delete(schema.postLikes).where(eq(schema.postLikes.postId, id));
      await pgDb.delete(schema.postComments).where(eq(schema.postComments.postId, id));
      await pgDb.delete(schema.posts).where(eq(schema.posts.id, id));
    });
  }

  public persistLikeInsert(like: PostLike): void {
    this.enqueue(`insertLike:${like.userId}:${like.postId}`, async () => {
      await pgDb.insert(schema.postLikes).values(like).onConflictDoNothing();
    });
  }

  public persistLikeDelete(postId: string, userId: string): void {
    this.enqueue(`deleteLike:${userId}:${postId}`, async () => {
      await pgDb
        .delete(schema.postLikes)
        .where(and(eq(schema.postLikes.postId, postId), eq(schema.postLikes.userId, userId)));
    });
  }

  public persistComment(comment: PostComment): void {
    const row = {
      id: comment.id,
      postId: comment.postId,
      userId: comment.userId,
      username: comment.username,
      userAvatar: comment.userAvatar,
      parentId: comment.parentId ?? null,
      text: comment.text,
      status: comment.status,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt ?? null,
    };
    this.enqueue(`upsertComment:${comment.id}`, async () => {
      await pgDb
        .insert(schema.postComments)
        .values(row)
        .onConflictDoUpdate({
          target: schema.postComments.id,
          set: row,
        });
    });
  }

  public removeComment(commentId: string): void {
    this.enqueue(`deleteComment:${commentId}`, async () => {
      await pgDb
        .delete(schema.postComments)
        .where(or(eq(schema.postComments.id, commentId), eq(schema.postComments.parentId, commentId)));
    });
  }

  public persistFollowInsert(follow: UserFollow): void {
    this.enqueue(`insertFollow:${follow.id}`, async () => {
      await pgDb.insert(schema.userFollows).values(follow).onConflictDoNothing();
    });
  }

  public persistFollowDelete(followerId: string, followingId: string): void {
    this.enqueue(`deleteFollow:${followerId}:${followingId}`, async () => {
      await pgDb
        .delete(schema.userFollows)
        .where(
          and(
            eq(schema.userFollows.followerId, followerId),
            eq(schema.userFollows.followingId, followingId)
          )
        );
    });
  }

  public persistNotification(item: NotificationItem): void {
    this.enqueue(`insertNotif:${item.id}`, async () => {
      await pgDb
        .insert(schema.notifications)
        .values({
          id: item.id,
          userId: item.userId,
          actorId: item.actorId ?? null,
          actorUsername: item.actorUsername ?? null,
          actorAvatar: item.actorAvatar ?? null,
          type: item.type,
          title: item.title ?? null,
          targetId: item.targetId ?? null,
          referenceId: item.referenceId ?? null,
          message: item.message,
          read: item.read,
          createdAt: item.createdAt,
        })
        .onConflictDoNothing();
    });
  }

  public persistNotificationsRead(userId: string, notificationId?: string): void {
    this.enqueue(`markNotifsRead:${userId}`, async () => {
      if (notificationId) {
        await pgDb
          .update(schema.notifications)
          .set({ read: true })
          .where(
            and(eq(schema.notifications.userId, userId), eq(schema.notifications.id, notificationId))
          );
      } else {
        await pgDb
          .update(schema.notifications)
          .set({ read: true })
          .where(eq(schema.notifications.userId, userId));
      }
    });
  }

  public persistReport(report: ContentReport): void {
    const row = {
      id: report.id,
      targetType: report.targetType,
      targetId: report.targetId,
      reporterId: report.reporterId,
      reporterUsername: report.reporterUsername,
      reason: report.reason,
      details: report.details ?? null,
      status: report.status,
      resolvedBy: report.resolvedBy ?? null,
      resolutionNote: report.resolutionNote ?? null,
      createdAt: report.createdAt,
      resolvedAt: report.resolvedAt ?? null,
    };
    this.enqueue(`upsertReport:${report.id}`, async () => {
      await pgDb
        .insert(schema.reports)
        .values(row)
        .onConflictDoUpdate({
          target: schema.reports.id,
          set: row,
        });
    });
  }

  public persistMediaFile(record: MediaFileRecord, binaryData?: string): void {
    this.enqueue(`insertMedia:${record.id}`, async () => {
      await pgDb
        .insert(schema.mediaFiles)
        .values({
          id: record.id,
          uploaderId: record.uploaderId,
          filename: record.filename,
          originalName: record.originalName,
          mediaType: record.mediaType,
          mimeType: record.mimeType ?? null,
          size: record.size ?? null,
          url: record.url,
          thumbnailUrl: record.thumbnailUrl ?? null,
          storageProvider: record.storageProvider,
          binaryData: binaryData ?? null,
          createdAt: record.createdAt,
        })
        .onConflictDoNothing();
    });
  }

  public removeMediaFileByUrl(url: string): void {
    this.enqueue(`deleteMediaByUrl:${url}`, async () => {
      await pgDb.delete(schema.mediaFiles).where(eq(schema.mediaFiles.url, url));
    });
  }

  public persistPayment(payment: PaymentTransaction): void {
    const row = {
      ...payment,
      paymentMethod: payment.paymentMethod ?? null,
      refundedAt: payment.refundedAt ?? null,
      refundReason: payment.refundReason ?? null,
      refundedBy: payment.refundedBy ?? null,
      originalPriceJpy: payment.originalPriceJpy ?? null,
      discountAmountJpy: payment.discountAmountJpy ?? null,
      pointsRedeemed: payment.pointsRedeemed ?? null,
      pointsDiscountJpy: payment.pointsDiscountJpy ?? null,
      checkoutSessionId: payment.checkoutSessionId ?? null,
      reservationId: payment.reservationId ?? null,
      receiptUrl: payment.receiptUrl ?? null,
      stripePaymentIntentId: payment.stripePaymentIntentId ?? null,
      metadata: payment.metadata ?? null,
    };
    this.enqueue(`upsertPayment:${payment.id}`, async () => {
      await pgDb
        .insert(schema.payments)
        .values(row)
        .onConflictDoUpdate({
          target: schema.payments.id,
          set: row,
        });
    });
  }

  public persistPointTransaction(tx: PointTransaction): void {
    this.enqueue(`insertPointTx:${tx.id}`, async () => {
      await pgDb.insert(schema.pointTransactions).values(tx).onConflictDoNothing();
    });
  }

  public persistPointReservation(res: PointReservation): void {
    const row = {
      ...res,
      checkoutSessionId: res.checkoutSessionId ?? null,
      releaseReason: res.releaseReason ?? null,
      resolvedAt: res.resolvedAt ?? null,
    };
    this.enqueue(`upsertPointRes:${res.id}`, async () => {
      await pgDb
        .insert(schema.pointReservations)
        .values(row)
        .onConflictDoUpdate({
          target: schema.pointReservations.id,
          set: row,
        });
    });
  }

  public persistCategory(cat: CategoryItem): void {
    const row = { ...cat, jpName: cat.jpName ?? null };
    this.enqueue(`upsertCategory:${cat.id}`, async () => {
      await pgDb
        .insert(schema.categories)
        .values(row)
        .onConflictDoUpdate({
          target: schema.categories.id,
          set: row,
        });
    });
  }

  public removeCategory(id: string): void {
    this.enqueue(`deleteCategory:${id}`, async () => {
      await pgDb.delete(schema.categories).where(eq(schema.categories.id, id));
    });
  }

  public persistEvent(evt: EventItem): void {
    const row = {
      ...evt,
      image: evt.image ?? null,
      capacity: evt.capacity ?? null,
      isFeatured: Boolean(evt.isFeatured),
    };
    this.enqueue(`upsertEvent:${evt.id}`, async () => {
      await pgDb
        .insert(schema.events)
        .values(row)
        .onConflictDoUpdate({
          target: schema.events.id,
          set: row,
        });
    });
  }

  public removeEvent(id: string): void {
    this.enqueue(`deleteEvent:${id}`, async () => {
      await pgDb.delete(schema.eventRegistrations).where(eq(schema.eventRegistrations.eventId, id));
      await pgDb.delete(schema.events).where(eq(schema.events.id, id));
    });
  }

  public persistEventRegistration(reg: EventRegistration): void {
    this.enqueue(`insertEventReg:${reg.id}`, async () => {
      await pgDb.insert(schema.eventRegistrations).values(reg).onConflictDoNothing();
    });
  }

  public persistQaItem(qa: QaItem): void {
    this.enqueue(`upsertQa:${qa.id}`, async () => {
      await pgDb
        .insert(schema.qaItems)
        .values(qa)
        .onConflictDoUpdate({
          target: schema.qaItems.id,
          set: qa,
        });
    });
  }

  public removeQaItem(id: string): void {
    this.enqueue(`deleteQa:${id}`, async () => {
      await pgDb.delete(schema.qaItems).where(eq(schema.qaItems.id, id));
    });
  }

  public persistAnnouncement(ann: AnnouncementItem): void {
    const row = { ...ann, linkUrl: ann.linkUrl ?? null };
    this.enqueue(`upsertAnn:${ann.id}`, async () => {
      await pgDb
        .insert(schema.announcements)
        .values(row)
        .onConflictDoUpdate({
          target: schema.announcements.id,
          set: row,
        });
    });
  }

  public removeAnnouncement(id: string): void {
    this.enqueue(`deleteAnn:${id}`, async () => {
      await pgDb.delete(schema.announcements).where(eq(schema.announcements.id, id));
    });
  }

  public persistKujiPrize(prize: KujiPrizeConfig): void {
    const row = {
      id: prize.id,
      budgetTier: prize.budgetTier,
      name: prize.name,
      jpName: prize.jpName,
      rarity: prize.rarity,
      price: prize.price,
      count: prize.count,
      emoji: prize.emoji,
      image: prize.image ?? '',
      category: prize.category ?? 'Japanese',
      description: prize.description,
      weight: prize.weight,
      isActive: prize.isActive,
      createdAt: prize.createdAt ?? null,
      updatedAt: prize.updatedAt ?? null,
    };
    this.enqueue(`upsertKuji:${prize.id}`, async () => {
      await pgDb
        .insert(schema.kujiPrizes)
        .values(row)
        .onConflictDoUpdate({
          target: schema.kujiPrizes.id,
          set: row,
        });
    });
  }

  public removeKujiPrize(id: string): void {
    this.enqueue(`deleteKuji:${id}`, async () => {
      await pgDb.delete(schema.kujiPrizes).where(eq(schema.kujiPrizes.id, id));
    });
  }

  public persistMealPlan(plan: MealPlanRecord): void {
    const row = {
      id: plan.id,
      userId: plan.userId,
      weekStartDate: plan.weekStartDate,
      weekEndDate: plan.weekEndDate,
      timezone: plan.timezone || 'Asia/Tokyo',
      schedule: (plan.schedule || {}) as Record<string, schema.StoredMealPlanEntry[]>,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
    this.enqueue(`upsertMealPlan:${plan.userId}:${plan.weekStartDate}`, async () => {
      await pgDb
        .insert(schema.mealPlans)
        .values(row)
        .onConflictDoUpdate({
          target: [schema.mealPlans.userId, schema.mealPlans.weekStartDate],
          set: {
            weekEndDate: row.weekEndDate,
            timezone: row.timezone,
            schedule: row.schedule,
            updatedAt: row.updatedAt,
          },
        });
    });
  }

  public removeMealPlan(userId: string, weekStartDate: string): void {
    this.enqueue(`deleteMealPlan:${userId}:${weekStartDate}`, async () => {
      await pgDb
        .delete(schema.mealPlans)
        .where(
          and(
            eq(schema.mealPlans.userId, userId),
            eq(schema.mealPlans.weekStartDate, weekStartDate)
          )
        );
    });
  }

  public persistAiLog(entry: AILogEntry): void {
    this.enqueue(`insertAiLog:${entry.id}`, async () => {
      await pgDb
        .insert(schema.aiLogs)
        .values({
          ...entry,
          userId: entry.userId ?? null,
          errorMessage: entry.errorMessage ?? null,
        })
        .onConflictDoNothing();
    });
  }

  public persistAuditLog(entry: AuditLogEntry): void {
    this.enqueue(`insertAuditLog:${entry.id}`, async () => {
      await pgDb
        .insert(schema.auditLogs)
        .values({
          ...entry,
          targetId: entry.targetId ?? null,
          ipAddress: entry.ipAddress ?? null,
        })
        .onConflictDoNothing();
    });
  }

  public persistSettings(settings: AppSettings): void {
    const now = new Date().toISOString();
    this.enqueue('upsertSettings', async () => {
      await pgDb
        .insert(schema.appSettings)
        .values({
          key: 'global',
          value: settings as unknown as Record<string, any>,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.appSettings.key,
          set: {
            value: settings as unknown as Record<string, any>,
            updatedAt: now,
          },
        });
    });
  }

  public async getDiscoveryCache<T = Record<string, any>>(cacheKey: string): Promise<T | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const rows = await pgDb
        .select()
        .from(schema.discoveryCache)
        .where(eq(schema.discoveryCache.cacheKey, cacheKey))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      if (row.expiresAt && new Date(row.expiresAt).getTime() < Date.now()) {
        return null;
      }
      return row.payload as T;
    } catch {
      return null;
    }
  }

  public async setDiscoveryCache(
    cacheKey: string,
    category: string,
    payload: Record<string, any>,
    options?: { country?: string; city?: string; ttlHours?: number }
  ): Promise<void> {
    if (!isCloudSqlConfigured()) return;
    const now = new Date();
    const ttlHours = options?.ttlHours ?? 168; // 7 days default for non-Google cultural/wiki records
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
    try {
      await pgDb
        .insert(schema.discoveryCache)
        .values({
          cacheKey,
          category,
          country: options?.country || '',
          city: options?.city || '',
          payload,
          updatedAt: now.toISOString(),
          expiresAt,
        })
        .onConflictDoUpdate({
          target: schema.discoveryCache.cacheKey,
          set: {
            payload,
            country: options?.country || '',
            city: options?.city || '',
            updatedAt: now.toISOString(),
            expiresAt,
          },
        });
    } catch (err) {
      console.error('[CloudSQL] discoveryCache write failed:', err);
    }
  }

  public async getTranslationCache(cacheKey: string): Promise<{ translatedText: string; sourceLang: string } | null> {
    if (!isCloudSqlConfigured()) return null;
    try {
      const rows = await pgDb
        .select({
          translatedText: schema.translationCache.translatedText,
          sourceLang: schema.translationCache.sourceLang,
        })
        .from(schema.translationCache)
        .where(eq(schema.translationCache.cacheKey, cacheKey))
        .limit(1);
      return rows[0] || null;
    } catch {
      return null;
    }
  }

  public async setTranslationCache(params: {
    cacheKey: string;
    sourceLang: string;
    targetLang: string;
    sourceText: string;
    translatedText: string;
    provider: string;
  }): Promise<void> {
    if (!isCloudSqlConfigured()) return;
    const now = new Date().toISOString();
    try {
      await pgDb
        .insert(schema.translationCache)
        .values({
          cacheKey: params.cacheKey,
          sourceLang: params.sourceLang,
          targetLang: params.targetLang,
          sourceText: params.sourceText,
          translatedText: params.translatedText,
          provider: params.provider,
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: schema.translationCache.cacheKey,
          set: {
            translatedText: params.translatedText,
            sourceLang: params.sourceLang,
            provider: params.provider,
            createdAt: now,
          },
        });
    } catch (err) {
      console.error('[CloudSQL] translationCache write failed:', err);
    }
  }
}

export const pgSync = new PgPersistenceManager();
