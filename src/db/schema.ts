import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    name: text('name').notNull(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    salt: text('salt').notNull(),
    role: text('role').notNull().default('user'),
    status: text('status').notNull().default('approved'),
    isApproved: boolean('is_approved').notNull().default(true),
    createdAt: text('created_at').notNull(),
    lastLoginAt: text('last_login_at'),
    avatar: text('avatar').notNull().default(''),
    coverPhoto: text('cover_photo').default(''),
    bio: text('bio').default(''),
    country: text('country').default(''),
    city: text('city').default(''),
    locationRegion: text('location_region').default(''),
    locationCountryCode: text('location_country_code').default(''),
    locationFlag: text('location_flag').default(''),
    locationLat: doublePrecision('location_lat'),
    locationLng: doublePrecision('location_lng'),
    locationSource: text('location_source').default(''),
    preferredLanguage: text('preferred_language').notNull().default('en'),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    rejectionReason: text('rejection_reason'),
    resetCodeHash: text('reset_code_hash'),
    resetCodeExpiresAt: text('reset_code_expires_at'),
    rewardPoints: integer('reward_points').notNull().default(0),
    reservedPoints: integer('reserved_points').notNull().default(0),
    rewardedPostIds: jsonb('rewarded_post_ids').$type<string[]>().notNull().default([]),
    subscription: jsonb('subscription').$type<Record<string, any>>().notNull().default({}),
    usage: jsonb('usage').$type<Record<string, any>>().notNull().default({}),
    deletedAt: text('deleted_at'),
    deletedBy: text('deleted_by'),
    preDeleteStatus: text('pre_delete_status'),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_username_idx').on(table.username),
    index('users_status_idx').on(table.status),
    index('users_deleted_at_idx').on(table.deletedAt),
  ]
);

export const posts = pgTable(
  'posts',
  {
    id: text('id').primaryKey(),
    authorId: text('author_id').notNull(),
    author: jsonb('author').$type<{ id: string; name?: string; username: string; avatar: string }>().notNull(),
    dish: text('dish').notNull(),
    image: text('image').notNull(),
    videoUrl: text('video_url'),
    media: jsonb('media').$type<any[]>().notNull().default([]),
    hashtags: jsonb('hashtags').$type<string[]>().notNull().default([]),
    description: text('description').notNull(),
    location: text('location').notNull().default(''),
    locationCountry: text('location_country').default(''),
    locationCity: text('location_city').default(''),
    locationLat: doublePrecision('location_lat'),
    locationLng: doublePrecision('location_lng'),
    likes: integer('likes').notNull().default(0),
    sharesCount: integer('shares_count').notNull().default(0),
    category: text('category').notNull().default('Traditional'),
    status: text('status').notNull().default('published'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isSponsored: boolean('is_sponsored').notNull().default(false),
    repostOf: text('repost_of'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at'),
    deletedAt: text('deleted_at'),
    deletedBy: text('deleted_by'),
    deletedScope: text('deleted_scope'),
    preDeleteStatus: text('pre_delete_status'),
  },
  (table) => [
    index('posts_author_id_idx').on(table.authorId),
    index('posts_status_idx').on(table.status),
    index('posts_created_at_idx').on(table.createdAt),
    index('posts_deleted_at_idx').on(table.deletedAt),
  ]
);

export const postMedia = pgTable(
  'post_media',
  {
    id: text('id').primaryKey(),
    postId: text('post_id').notNull(),
    url: text('url').notNull(),
    thumbnailUrl: text('thumbnail_url'),
    mediaType: text('media_type').notNull().default('image'),
    caption: text('caption').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(0),
    mimeType: text('mime_type'),
    size: integer('size'),
    name: text('name'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('post_media_post_id_idx').on(table.postId),
    index('post_media_post_order_idx').on(table.postId, table.displayOrder),
  ]
);

export const postLikes = pgTable(
  'post_likes',
  {
    id: text('id').primaryKey(),
    postId: text('post_id').notNull(),
    userId: text('user_id').notNull(),
    username: text('username').notNull(),
    avatar: text('avatar').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('post_likes_user_post_uidx').on(table.userId, table.postId),
    index('post_likes_post_id_idx').on(table.postId),
  ]
);

export const postComments = pgTable(
  'post_comments',
  {
    id: text('id').primaryKey(),
    postId: text('post_id').notNull(),
    userId: text('user_id').notNull(),
    username: text('username').notNull(),
    userAvatar: text('user_avatar').notNull().default(''),
    parentId: text('parent_id'),
    text: text('text').notNull(),
    status: text('status').notNull().default('visible'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at'),
  },
  (table) => [
    index('post_comments_post_id_idx').on(table.postId),
    index('post_comments_user_id_idx').on(table.userId),
  ]
);

export const userFollows = pgTable(
  'user_follows',
  {
    id: text('id').primaryKey(),
    followerId: text('follower_id').notNull(),
    followingId: text('following_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('user_follows_pair_uidx').on(table.followerId, table.followingId),
    index('user_follows_follower_idx').on(table.followerId),
    index('user_follows_following_idx').on(table.followingId),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    actorId: text('actor_id'),
    actorUsername: text('actor_username'),
    actorAvatar: text('actor_avatar'),
    type: text('type').notNull(),
    title: text('title'),
    targetId: text('target_id'),
    referenceId: text('reference_id'),
    message: text('message').notNull(),
    read: boolean('read').notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('notifications_user_id_idx').on(table.userId)]
);

export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  reporterId: text('reporter_id').notNull(),
  reporterUsername: text('reporter_username').notNull(),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status').notNull().default('open'),
  resolvedBy: text('resolved_by'),
  resolutionNote: text('resolution_note'),
  createdAt: text('created_at').notNull(),
  resolvedAt: text('resolved_at'),
});

export const mediaFiles = pgTable('media_files', {
  id: text('id').primaryKey(),
  uploaderId: text('uploader_id').notNull(),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull(),
  mediaType: text('media_type').notNull(),
  mimeType: text('mime_type'),
  size: integer('size'),
  url: text('url').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  storageProvider: text('storage_provider').notNull().default('local'),
  binaryData: text('binary_data'),
  createdAt: text('created_at').notNull(),
});

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    userEmail: text('user_email').notNull(),
    username: text('username').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('jpy'),
    plan: text('plan').notNull(),
    provider: text('provider').notNull(),
    paymentMethod: text('payment_method'),
    status: text('status').notNull(),
    createdAt: text('created_at').notNull(),
    refundedAt: text('refunded_at'),
    refundReason: text('refund_reason'),
    refundedBy: text('refunded_by'),
    originalPriceJpy: integer('original_price_jpy'),
    discountAmountJpy: integer('discount_amount_jpy'),
    pointsRedeemed: integer('points_redeemed'),
    pointsDiscountJpy: integer('points_discount_jpy'),
    checkoutSessionId: text('checkout_session_id'),
    reservationId: text('reservation_id'),
    receiptUrl: text('receipt_url'),
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    metadata: jsonb('metadata').$type<Record<string, any>>(),
  },
  (table) => [index('payments_user_id_idx').on(table.userId)]
);

export const pointTransactions = pgTable(
  'point_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    type: text('type').notNull(),
    amount: integer('amount').notNull(),
    yenValue: integer('yen_value').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    reservedAfter: integer('reserved_after').notNull(),
    referenceId: text('reference_id').notNull(),
    description: text('description').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('point_tx_user_id_idx').on(table.userId)]
);

export const pointReservations = pgTable(
  'point_reservations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    plan: text('plan').notNull(),
    pointsReserved: integer('points_reserved').notNull(),
    originalPriceJpy: integer('original_price_jpy').notNull(),
    discountAmountJpy: integer('discount_amount_jpy').notNull(),
    discountedPriceJpy: integer('discounted_price_jpy').notNull(),
    remainingAmountJpy: integer('remaining_amount_jpy').notNull(),
    paymentMethod: text('payment_method').notNull(),
    checkoutSessionId: text('checkout_session_id'),
    status: text('status').notNull().default('reserved'),
    releaseReason: text('release_reason'),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => [index('point_res_user_id_idx').on(table.userId)]
);

export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  jpName: text('jp_name'),
  icon: text('icon').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  order: integer('order').notNull().default(0),
});

export const events = pgTable('events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  location: text('location').notNull(),
  date: text('date').notNull(),
  category: text('category').notNull(),
  image: text('image'),
  capacity: integer('capacity'),
  isFeatured: boolean('is_featured').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const eventRegistrations = pgTable(
  'event_registrations',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id').notNull(),
    userId: text('user_id').notNull(),
    username: text('username').notNull(),
    email: text('email').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('event_reg_user_event_uidx').on(table.eventId, table.userId)]
);

export const qaItems = pgTable('qa_items', {
  id: text('id').primaryKey(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  category: text('category').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  order: integer('order').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('info'),
  linkUrl: text('link_url'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const kujiPrizes = pgTable('kuji_prizes', {
  id: text('id').primaryKey(),
  budgetTier: text('budget_tier').notNull(),
  name: text('name').notNull(),
  jpName: text('jp_name').notNull(),
  rarity: text('rarity').notNull(),
  price: text('price').notNull(),
  count: integer('count').notNull().default(0),
  emoji: text('emoji').notNull(),
  image: text('image').default(''),
  category: text('category').notNull().default('Japanese'),
  description: text('description').notNull(),
  weight: integer('weight').notNull().default(10),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

export const aiLogs = pgTable('ai_logs', {
  id: text('id').primaryKey(),
  timestamp: text('timestamp').notNull(),
  userId: text('user_id'),
  promptSnippet: text('prompt_snippet').notNull(),
  model: text('model').notNull(),
  status: text('status').notNull(),
  latencyMs: integer('latency_ms').notNull().default(0),
  tokensUsed: integer('tokens_used').notNull().default(0),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
  errorMessage: text('error_message'),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  timestamp: text('timestamp').notNull(),
  adminId: text('admin_id').notNull(),
  adminUsername: text('admin_username').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  details: text('details').notNull(),
  ipAddress: text('ip_address'),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, any>>().notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const discoveryCache = pgTable(
  'discovery_cache',
  {
    cacheKey: text('cache_key').primaryKey(),
    category: text('category').notNull(),
    country: text('country').default(''),
    city: text('city').default(''),
    payload: jsonb('payload').$type<Record<string, any>>().notNull(),
    updatedAt: text('updated_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (table) => [index('discovery_cache_category_idx').on(table.category)]
);

export const translationCache = pgTable(
  'translation_cache',
  {
    cacheKey: text('cache_key').primaryKey(),
    sourceLang: text('source_lang').notNull().default('auto'),
    targetLang: text('target_lang').notNull(),
    sourceText: text('source_text').notNull(),
    translatedText: text('translated_text').notNull(),
    provider: text('provider').notNull().default('translate'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('translation_cache_target_lang_idx').on(table.targetLang)]
);

export interface StoredAiMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  model?: string;
  sources?: Array<{ title: string; url: string }>;
  isError?: boolean;
}

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    title: text('title').notNull(),
    messages: jsonb('messages').$type<StoredAiMessage[]>().notNull().default([]),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('ai_conversations_user_id_idx').on(table.userId),
    index('ai_conversations_updated_at_idx').on(table.updatedAt),
  ]
);

export interface StoredMealPlanEntry {
  id: string;
  postId?: string;
  dish: string;
  image?: string;
  category?: string;
  location?: string;
  description?: string;
  authorId?: string;
  authorUsername?: string;
  authorName?: string;
  authorAvatar?: string;
  addedAt: string;
}

export const mealPlans = pgTable(
  'meal_plans',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    weekStartDate: text('week_start_date').notNull(),
    weekEndDate: text('week_end_date').notNull(),
    timezone: text('timezone').notNull().default('Asia/Tokyo'),
    schedule: jsonb('schedule').$type<Record<string, StoredMealPlanEntry[]>>().notNull().default({}),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('meal_plans_user_week_uidx').on(table.userId, table.weekStartDate),
    index('meal_plans_user_id_idx').on(table.userId),
    index('meal_plans_week_start_idx').on(table.weekStartDate),
  ]
);

export const dailyQuizzes = pgTable(
  'daily_quizzes',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    scheduledDate: text('scheduled_date'),
    category: text('category').notNull().default('Global Food Culture'),
    status: text('status').notNull().default('draft'),
    source: text('source').notNull().default('manual'),
    generationStatus: text('generation_status').notNull().default('manual'),
    validationStatus: text('validation_status').notNull().default('valid'),
    validationErrors: jsonb('validation_errors').$type<string[]>().notNull().default([]),
    generationRunId: text('generation_run_id'),
    difficultyMix: text('difficulty_mix').notNull().default('mixed'),
    isFallbackReserve: boolean('is_fallback_reserve').notNull().default(false),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    rejectedReason: text('rejected_reason'),
    publishedAt: text('published_at'),
    completedAt: text('completed_at'),
    createdBy: text('created_by'),
    updatedBy: text('updated_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('daily_quizzes_scheduled_date_idx').on(table.scheduledDate),
    index('daily_quizzes_status_idx').on(table.status),
    index('daily_quizzes_validation_status_idx').on(table.validationStatus),
  ]
);

export const dailyQuizQuestions = pgTable(
  'daily_quiz_questions',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id').notNull(),
    questionOrder: integer('question_order').notNull(),
    category: text('category').notNull().default('Global Food Culture'),
    difficulty: text('difficulty').notNull().default('medium'),
    prompt: text('prompt').notNull(),
    normalizedPrompt: text('normalized_prompt').notNull(),
    options: jsonb('options').$type<string[]>().notNull().default([]),
    correctIndex: integer('correct_index').notNull().default(0),
    explanation: text('explanation').notNull(),
    imageUrl: text('image_url'),
    validationStatus: text('validation_status').notNull().default('valid'),
    validationNote: text('validation_note'),
    factVerified: boolean('fact_verified').notNull().default(false),
    verificationSource: text('verification_source'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('daily_quiz_questions_quiz_order_uidx').on(table.quizId, table.questionOrder),
    index('daily_quiz_questions_quiz_id_idx').on(table.quizId),
    index('daily_quiz_questions_norm_prompt_idx').on(table.normalizedPrompt),
  ]
);

export interface DailyQuizGenerationErrorItem {
  date?: string;
  questionOrder?: number;
  code: string;
  message: string;
  promptSnippet?: string;
}

export const dailyQuizAiSettings = pgTable('daily_quiz_ai_settings', {
  id: text('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  autoPublish: boolean('auto_publish').notNull().default(true),
  publishTimeJst: text('publish_time_jst').notNull().default('09:00'),
  timezone: text('timezone').notNull().default('Asia/Tokyo'),
  aheadDays: integer('ahead_days').notNull().default(30),
  fallbackReserveTarget: integer('fallback_reserve_target').notNull().default(3),
  selectedCategories: jsonb('selected_categories').$type<string[]>().notNull().default([]),
  difficultyLevels: jsonb('difficulty_levels').$type<string[]>().notNull().default(['easy', 'medium', 'hard']),
  lastAutoRunAt: text('last_auto_run_at'),
  lastScheduledDateAttempted: text('last_scheduled_date_attempted'),
  lastPublishedDate: text('last_published_date'),
  lastErrorAt: text('last_error_at'),
  lastErrorMessage: text('last_error_message'),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull(),
});

export const dailyQuizGenerationLogs = pgTable(
  'daily_quiz_generation_logs',
  {
    id: text('id').primaryKey(),
    triggerType: text('trigger_type').notNull(),
    status: text('status').notNull(),
    targetDates: jsonb('target_dates').$type<string[]>().notNull().default([]),
    requestedCount: integer('requested_count').notNull().default(1),
    generatedCount: integer('generated_count').notNull().default(0),
    validatedCount: integer('validated_count').notNull().default(0),
    rejectedCount: integer('rejected_count').notNull().default(0),
    retriedQuestionsCount: integer('retried_questions_count').notNull().default(0),
    createdQuizIds: jsonb('created_quiz_ids').$type<string[]>().notNull().default([]),
    errors: jsonb('errors').$type<DailyQuizGenerationErrorItem[]>().notNull().default([]),
    modelUsed: text('model_used'),
    createdBy: text('created_by'),
    startedAt: text('started_at').notNull(),
    completedAt: text('completed_at'),
  },
  (table) => [
    index('daily_quiz_gen_logs_started_at_idx').on(table.startedAt),
    index('daily_quiz_gen_logs_status_idx').on(table.status),
  ]
);

export const dailyQuizAttempts = pgTable(
  'daily_quiz_attempts',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id').notNull(),
    userId: text('user_id').notNull(),
    quizDate: text('quiz_date').notNull(),
    currentStep: integer('current_step').notNull().default(1),
    status: text('status').notNull().default('in_progress'),
    score: integer('score').notNull().default(0),
    pointAwarded: boolean('point_awarded').notNull().default(false),
    pointTransactionId: text('point_transaction_id'),
    startedAt: text('started_at').notNull(),
    completedAt: text('completed_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('daily_quiz_attempts_user_quiz_uidx').on(table.userId, table.quizId),
    uniqueIndex('daily_quiz_attempts_user_date_uidx').on(table.userId, table.quizDate),
    index('daily_quiz_attempts_quiz_id_idx').on(table.quizId),
    index('daily_quiz_attempts_user_id_idx').on(table.userId),
  ]
);

export const dailyQuizAnswers = pgTable(
  'daily_quiz_answers',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id').notNull(),
    quizId: text('quiz_id').notNull(),
    questionId: text('question_id').notNull(),
    userId: text('user_id').notNull(),
    questionOrder: integer('question_order').notNull(),
    selectedIndex: integer('selected_index').notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    answeredAt: text('answered_at').notNull(),
  },
  (table) => [
    uniqueIndex('daily_quiz_answers_attempt_order_uidx').on(table.attemptId, table.questionOrder),
    uniqueIndex('daily_quiz_answers_user_question_uidx').on(table.userId, table.questionId),
    index('daily_quiz_answers_quiz_id_idx').on(table.quizId),
    index('daily_quiz_answers_question_id_idx').on(table.questionId),
  ]
);

export const schemaMigrations = pgTable('schema_migrations', {
  version: text('version').primaryKey(),
  description: text('description').notNull(),
  appliedAt: text('applied_at').notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  posts: many(posts),
  likes: many(postLikes),
  comments: many(postComments),
  aiConversations: many(aiConversations),
  mealPlans: many(mealPlans),
  dailyQuizAttempts: many(dailyQuizAttempts),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  authorUser: one(users, {
    fields: [posts.authorId],
    references: [users.id],
  }),
  mediaItems: many(postMedia),
  likes: many(postLikes),
  comments: many(postComments),
}));

export const postMediaRelations = relations(postMedia, ({ one }) => ({
  post: one(posts, {
    fields: [postMedia.postId],
    references: [posts.id],
  }),
}));

export const mealPlansRelations = relations(mealPlans, ({ one }) => ({
  user: one(users, {
    fields: [mealPlans.userId],
    references: [users.id],
  }),
}));

export const dailyQuizzesRelations = relations(dailyQuizzes, ({ many }) => ({
  questions: many(dailyQuizQuestions),
  attempts: many(dailyQuizAttempts),
  answers: many(dailyQuizAnswers),
}));

export const dailyQuizQuestionsRelations = relations(dailyQuizQuestions, ({ one, many }) => ({
  quiz: one(dailyQuizzes, {
    fields: [dailyQuizQuestions.quizId],
    references: [dailyQuizzes.id],
  }),
  answers: many(dailyQuizAnswers),
}));

export const dailyQuizAttemptsRelations = relations(dailyQuizAttempts, ({ one, many }) => ({
  quiz: one(dailyQuizzes, {
    fields: [dailyQuizAttempts.quizId],
    references: [dailyQuizzes.id],
  }),
  user: one(users, {
    fields: [dailyQuizAttempts.userId],
    references: [users.id],
  }),
  answers: many(dailyQuizAnswers),
}));

export const dailyQuizAnswersRelations = relations(dailyQuizAnswers, ({ one }) => ({
  attempt: one(dailyQuizAttempts, {
    fields: [dailyQuizAnswers.attemptId],
    references: [dailyQuizAttempts.id],
  }),
  quiz: one(dailyQuizzes, {
    fields: [dailyQuizAnswers.quizId],
    references: [dailyQuizzes.id],
  }),
  question: one(dailyQuizQuestions, {
    fields: [dailyQuizAnswers.questionId],
    references: [dailyQuizQuestions.id],
  }),
  user: one(users, {
    fields: [dailyQuizAnswers.userId],
    references: [users.id],
  }),
}));
