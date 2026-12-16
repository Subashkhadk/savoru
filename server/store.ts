import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import {
  PRICING_PLANS,
  POINTS_TO_YEN_RATE,
  POST_PUBLISH_REWARD_POINTS,
  RESERVATION_TTL_MINUTES,
  KONBINI_EXPIRES_AFTER_DAYS,
  PremiumPlanKey,
  SupportedPaymentMethod,
  calculatePremiumQuote,
} from './pricing';
import { isCloudSqlConfigured } from '../src/db/index.ts';
import { pgSync } from './pgPersistence.ts';
import { deleteStoredMedia } from './mediaStorage.ts';

export type SubscriptionTier = 'free' | 'premium';
export type SubscriptionPlan = 'monthly' | 'yearly' | 'lifetime' | null;

export interface UserSubscription {
  tier: SubscriptionTier;
  plan: SubscriptionPlan;
  status: 'active' | 'expired' | 'canceled' | 'none';
  isActive?: boolean;
  startedAt?: string;
  expiresAt?: string | null; // null if lifetime/admin, or ISO string
  canceledAt?: string | null;
  updatedAt?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
}

export interface UserUsageCounters {
  kujiUses: number;           // Lifetime uses (Free limit: 5)
  aiUses: number;             // Lifetime uses (Free limit: 5)
  plannerUses: number;        // Lifetime uses (Free limit: 5)
  monthlyPostCounts: Record<string, number>; // e.g. { "2026-11": 2 } (Free limit: 5 per month)
  lastUsedAt?: {
    kuji?: string;
    ai?: string;
    planner?: string;
    post?: string;
  };
}

export const FREE_LIMITS = {
  kuji: 5,     // 5 lifetime uses
  ai: 5,       // 5 lifetime uses
  planner: 5,  // 5 lifetime uses
  post: 5,     // 5 posts per calendar month
} as const;

export interface PointTransaction {
  id: string;
  userId: string;
  type: 'earn_post' | 'earn_quiz' | 'reserve' | 'release' | 'redeem' | 'admin_adjust' | 'refund';
  amount: number; // + for earn/release, - for reserve/redeem
  yenValue: number;
  balanceAfter: number;
  reservedAfter: number;
  referenceId: string;
  description: string;
  createdAt: string;
}

export interface PointReservation {
  id: string;
  userId: string;
  plan: PremiumPlanKey;
  pointsReserved: number;
  originalPriceJpy: number;
  discountAmountJpy: number;
  discountedPriceJpy: number;
  remainingAmountJpy: number;
  paymentMethod: SupportedPaymentMethod;
  checkoutSessionId?: string;
  status: 'reserved' | 'confirmed' | 'released';
  releaseReason?: 'failed' | 'expired' | 'canceled' | 'stripe_error';
  createdAt: string;
  expiresAt: string;
  resolvedAt?: string;
}

export interface PaymentTransaction {
  id: string;
  userId: string;
  userEmail: string;
  username: string;
  amount: number;
  currency: string;
  plan: 'monthly' | 'yearly';
  provider: string; // 'stripe' | 'points' | 'admin_grant' | 'system'
  paymentMethod?: string; // 'card' | 'konbini' | 'points' | 'auto'
  status: 'succeeded' | 'failed' | 'pending' | 'expired' | 'refunded';
  createdAt: string;
  refundedAt?: string;
  refundReason?: string;
  refundedBy?: string;
  originalPriceJpy?: number;
  discountAmountJpy?: number;
  pointsRedeemed?: number;
  pointsDiscountJpy?: number;
  checkoutSessionId?: string;
  reservationId?: string;
  receiptUrl?: string;
  stripePaymentIntentId?: string;
  metadata?: Record<string, any>;
}

export type UserRole = 'super_admin' | 'admin' | 'user';
export type UserStatus = 'approved' | 'active' | 'pending' | 'suspended' | 'rejected' | 'deactivated' | 'deleted';

export function isUserApprovedStatus(status?: string): boolean {
  return status === 'approved' || status === 'active';
}

export function isUserDeleted(user?: Pick<User, 'status' | 'deletedAt'> | null): boolean {
  return Boolean(user && (user.status === 'deleted' || Boolean(user.deletedAt)));
}

export function isPostDeleted(post?: Pick<PostItem, 'deletedAt'> | null): boolean {
  return Boolean(post && post.deletedAt);
}

export interface User {
  id: string;
  firebaseUid?: string;
  name?: string;
  username: string;
  email: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  status: UserStatus;
  isApproved?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  avatar: string;
  coverPhoto?: string;
  bio?: string;
  country?: string;
  city?: string;
  locationRegion?: string;
  locationCountryCode?: string;
  locationFlag?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationSource?: 'manual' | 'gps' | '';
  preferredLanguage?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  resetCodeHash?: string;
  resetCodeExpiresAt?: string;
  rewardPoints?: number;
  reservedPoints?: number;
  rewardedPostIds?: string[];
  subscription?: UserSubscription;
  usage?: UserUsageCounters;
  deletedAt?: string;
  deletedBy?: string;
  preDeleteStatus?: UserStatus;
}

export interface MediaAttachment {
  id: string;
  postId?: string;
  url: string;
  thumbnailUrl?: string;
  mediaType: 'image' | 'video';
  caption?: string;
  displayOrder?: number;
  createdAt?: string;
  mimeType?: string;
  size?: number;
  name?: string;
}

export interface MediaFileRecord extends MediaAttachment {
  uploaderId: string;
  filename: string;
  originalName: string;
  storageProvider: 'local' | 'cloudinary';
  binaryData?: string;
  createdAt: string;
}

export interface PostItem {
  id: string;
  author: {
    id: string;
    name?: string;
    username: string;
    avatar: string;
  };
  dish: string;
  image: string;
  videoUrl?: string;
  media?: MediaAttachment[];
  hashtags?: string[];
  description: string;
  location: string;
  locationCountry?: string;
  locationCity?: string;
  locationLat?: number;
  locationLng?: number;
  likes: number;
  sharesCount?: number;
  category: string;
  status: 'published' | 'draft' | 'flagged' | 'hidden';
  isFeatured?: boolean;
  isSponsored?: boolean;
  repostOf?: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
  deletedBy?: string;
  deletedScope?: 'post' | 'account';
  preDeleteStatus?: 'published' | 'draft' | 'flagged' | 'hidden';
}

export interface PostLike {
  id: string;
  postId: string;
  userId: string;
  username: string;
  avatar: string;
  createdAt: string;
}

export interface PostComment {
  id: string;
  postId: string;
  userId: string;
  username: string;
  userName?: string;
  userAvatar: string;
  parentId?: string | null;
  text: string;
  status: 'visible' | 'hidden';
  createdAt: string;
  updatedAt?: string;
}

export interface UserFollow {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  actorId?: string;
  actorUsername?: string;
  actorAvatar?: string;
  type:
    | 'like'
    | 'comment'
    | 'reply'
    | 'follow'
    | 'registration'
    | 'registration_pending'
    | 'account_status'
    | 'admin'
    | 'points'
    | 'report'
    | 'system';
  title?: string;
  targetId?: string;
  referenceId?: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface ContentReport {
  id: string;
  targetType: 'post' | 'comment' | 'user';
  targetId: string;
  reporterId: string;
  reporterUsername: string;
  reason: string;
  details?: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolvedBy?: string;
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  jpName?: string;
  icon: string;
  isActive: boolean;
  order: number;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  location: string;
  date: string;
  category: string;
  image?: string;
  capacity?: number;
  isFeatured?: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  userId: string;
  username: string;
  email: string;
  createdAt: string;
}

export interface QaItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  isActive: boolean;
  order: number;
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'promo' | 'warning';
  linkUrl?: string;
  isActive: boolean;
  createdAt: string;
}

export interface KujiPrizeConfig {
  id: string;
  budgetTier: string; // '500' | '1000' | '1500' | '2000' | '3000' | '5000' or custom
  name: string;
  jpName: string;
  rarity: 'S' | 'A' | 'B' | 'C';
  price: string;
  count: number;
  emoji: string;
  image?: string;
  category?: string;
  description: string;
  weight: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type MealPlanDayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export const MEAL_PLAN_DAY_KEYS: MealPlanDayKey[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface MealPlanEntry {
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

export interface MealPlanRecord {
  id: string;
  userId: string;
  weekStartDate: string; // YYYY-MM-DD (Monday)
  weekEndDate: string;   // YYYY-MM-DD (Sunday)
  timezone: string;
  schedule: Record<string, MealPlanEntry[]>;
  createdAt: string;
  updatedAt: string;
}

export interface AILogEntry {
  id: string;
  timestamp: string;
  userId?: string;
  promptSnippet: string;
  model: string;
  status: 'success' | 'error';
  latencyMs: number;
  tokensUsed: number;
  estimatedCostUsd: number;
  errorMessage?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  adminId: string;
  adminUsername: string;
  action: string;
  targetType: 'user' | 'post' | 'comment' | 'report' | 'kuji' | 'quiz' | 'ai_config' | 'settings' | 'auth' | 'content' | 'points' | 'payment';
  targetId?: string;
  details: string;
  ipAddress?: string;
}

export interface AppSettings {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  requireRegistrationApproval: boolean;
  dailyAiLimitPerUser: number;
  defaultModel: string;
  temperature: number;
  maxOutputTokens: number;
  systemPrompt: string;
  appTimezone?: string;
  featureFlags: {
    kujiEnabled: boolean;
    mapEnabled: boolean;
    communityEnabled: boolean;
    aiAssistantEnabled: boolean;
  };
}

export interface DatabaseSchema {
  users: User[];
  posts: PostItem[];
  likes: PostLike[];
  comments: PostComment[];
  follows: UserFollow[];
  notifications: NotificationItem[];
  reports: ContentReport[];
  mediaFiles: MediaFileRecord[];
  categories: CategoryItem[];
  events: EventItem[];
  eventRegistrations: EventRegistration[];
  qaItems: QaItem[];
  announcements: AnnouncementItem[];
  kujiPrizes: KujiPrizeConfig[];
  mealPlans?: MealPlanRecord[];
  aiLogs: AILogEntry[];
  auditLogs: AuditLogEntry[];
  payments: PaymentTransaction[];
  pointTransactions: PointTransaction[];
  pointReservations: PointReservation[];
  settings: AppSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'savoru_db.json');

// Password hashing utility using PBKDF2
export function hashPassword(password: string, salt?: string): { hash: string; passwordHash: string; salt: string } {
  const generatedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, generatedSalt, 1000, 64, 'sha512').toString('hex');
  return { hash, passwordHash: hash, salt: generatedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!password || !hash || !salt) return false;
  try {
    const { hash: calculated } = hashPassword(password, salt);
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calculated, 'hex'));
  } catch (err) {
    return false;
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  maintenanceMode: false,
  maintenanceMessage: 'SAVORU is currently undergoing scheduled maintenance. Please check back shortly.',
  allowNewRegistrations: true,
  requireRegistrationApproval: false,
  dailyAiLimitPerUser: 50,
  defaultModel: 'gemini-4-hydrogen',
  temperature: 0.7,
  maxOutputTokens: 2048,
  systemPrompt:
    'You are SAVORU AI — an intelligent, accurate, universal multilingual AI assistant. Automatically detect the language and writing style of each user message and reply in that same language unless they ask for another language. Answer questions across all domains while keeping SAVORU culinary and cultural expertise available when relevant.',
  appTimezone: 'Asia/Tokyo',
  featureFlags: {
    kujiEnabled: true,
    mapEnabled: true,
    communityEnabled: true,
    aiAssistantEnabled: true,
  },
};

const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'cat-street', name: 'Street Food', jpName: '屋台料理', icon: '🥟', isActive: true, order: 1 },
  { id: 'cat-traditional', name: 'Traditional', jpName: '伝統料理', icon: '🍱', isActive: true, order: 2 },
  { id: 'cat-fine', name: 'Fine Dining', jpName: '名店・懐石', icon: '🍣', isActive: true, order: 3 },
  { id: 'cat-noodles', name: 'Noodles & Ramen', jpName: '麺処', icon: '🍜', isActive: true, order: 4 },
  { id: 'cat-dessert', name: 'Dessert & Sweets', jpName: '和洋甘味', icon: '🍵', isActive: true, order: 5 },
  { id: 'cat-plant', name: 'Plant-Based', jpName: '精進・ヴィーガン', icon: '🥬', isActive: true, order: 6 },
];

const DEFAULT_EVENTS: EventItem[] = [
  {
    id: 'evt-tokyo-ramen',
    title: 'Shinjuku Night Ramen Tasting Walk',
    description: 'Explore three artisan ramen counters in Shinjuku with broth pairing notes from local chefs.',
    location: 'Shinjuku, Tokyo',
    date: new Date(Date.now() + 7 * 86400000).toISOString(),
    category: 'Tasting Tour',
    image: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&q=80&w=800',
    capacity: 25,
    isFeatured: true,
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'evt-ktm-momo',
    title: 'Himalayan Momo & Timur Spice Workshop',
    description: 'Hands-on pleating workshop and roasted tomato-sesame achar tasting with Kathmandu home cooks.',
    location: 'Thamel, Kathmandu / Online Stream',
    date: new Date(Date.now() + 14 * 86400000).toISOString(),
    category: 'Workshop',
    image: 'https://images.unsplash.com/photo-1625937659734-026857106093?auto=format&fit=crop&q=80&w=800',
    capacity: 40,
    isFeatured: false,
    isActive: true,
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_QA_ITEMS: QaItem[] = [
  {
    id: 'qa-1',
    question: 'How do SAVORU Reward Points work?',
    answer: 'Every newly published original dish post awards +1 Point (1 Point = ¥1). Points can be redeemed for partial or 100% full payment toward Monthly (¥499) or Yearly (¥4,491 — 25% off ¥5,988) Premium memberships.',
    category: 'Rewards & Premium',
    isActive: true,
    order: 1,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'qa-2',
    question: 'Can I start posting, liking, and commenting right after signing up?',
    answer: 'Yes! Valid registrations are automatically approved immediately upon sign-up, so you can publish food stories, like dishes, and join discussions right away.',
    category: 'Account & Safety',
    isActive: true,
    order: 2,
    createdAt: new Date().toISOString(),
  },
];

const DEFAULT_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'ann-welcome',
    title: 'Earn +1 Reward Point (¥1 Value) Per Original Post',
    message: 'Share real food photos or cooking videos to earn points toward Monthly (¥499) or 25% OFF Yearly (¥4,491) Premium!',
    type: 'promo',
    linkUrl: '/profile',
    isActive: true,
    createdAt: new Date().toISOString(),
  },
];

function createInitialDatabase(): DatabaseSchema {
  // Initial Admin password
  const adminPass = process.env.ADMIN_PASSWORD || 'SavoruAdmin2026!';
  const { hash, salt } = hashPassword(adminPass);

  const initialAdmin: User = {
    id: 'user-admin-root',
    name: 'Root Super Admin',
    username: 'admin',
    email: 'admin@savoru.com',
    passwordHash: hash,
    salt,
    role: 'super_admin',
    status: 'active',
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
    bio: 'Lead Platform Super Administrator for SAVORU.',
    country: 'Japan',
  };

  // Seed demo regular users
  const demoUsers: User[] = [
    {
      id: 'user-foodie-nepa',
      username: 'foodie_nepa',
      email: 'nepa@savoru.com',
      ...hashPassword('Welcome123!'),
      role: 'user',
      status: 'active',
      createdAt: new Date(Date.now() - 14 * 86400000).toISOString(),
      lastLoginAt: new Date(Date.now() - 3600000).toISOString(),
      avatar: 'https://i.pravatar.cc/150?u=foodie_nepa',
      bio: 'Kathmandu street food lover & momo fanatic.',
      country: 'Nepal',
    },
    {
      id: 'user-sushi-lover',
      username: 'sushi_lover',
      email: 'sushi@savoru.com',
      ...hashPassword('Welcome123!'),
      role: 'user',
      status: 'active',
      createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      lastLoginAt: new Date(Date.now() - 86400000).toISOString(),
      avatar: 'https://i.pravatar.cc/150?u=sushi_lover',
      bio: 'Tokyo food explorer, always hunting for the best Edomae sushi.',
      country: 'Japan',
    },
    {
      id: 'user-italian-chef',
      username: 'italian_chef',
      email: 'marco@savoru.com',
      ...hashPassword('Welcome123!'),
      role: 'user',
      status: 'active',
      createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      lastLoginAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      avatar: 'https://i.pravatar.cc/150?u=italian_chef',
      bio: 'Preserving authentic Roman carbonara traditions. No cream!',
      country: 'Italy',
    },
    {
      id: 'user-suspended-test',
      username: 'spammer_bot',
      email: 'spam@badactor.net',
      ...hashPassword('BadPassword999!'),
      role: 'user',
      status: 'suspended',
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      lastLoginAt: new Date(Date.now() - 86400000).toISOString(),
      avatar: 'https://i.pravatar.cc/150?u=spammer_bot',
      bio: 'Commercial advertising account.',
    },
  ];

  // Seed initial community & feed posts
  const initialPosts: PostItem[] = [
    {
      id: 'post-1',
      author: {
        id: 'user-foodie-nepa',
        username: 'foodie_nepa',
        avatar: 'https://i.pravatar.cc/150?u=foodie_nepa',
      },
      dish: 'Steamed Buff Momo with Sesame Achar',
      image: 'https://images.unsplash.com/photo-1625937659734-026857106093?auto=format&fit=crop&q=80&w=800',
      description: 'Steamed dumplings filled with spiced minced meat, scallions, and timur pepper, paired with roasted tomato-sesame dip.',
      location: 'Kathmandu, Nepal',
      likes: 128,
      category: 'Traditional',
      status: 'published',
      createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    },
    {
      id: 'post-2',
      author: {
        id: 'user-sushi-lover',
        username: 'sushi_lover',
        avatar: 'https://i.pravatar.cc/150?u=sushi_lover',
      },
      dish: 'Salmon & Otoro Nigiri Flight',
      image: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&q=80&w=800',
      description: 'Fresh bluefin fatty tuna and Atlantic salmon cuts brushed with warm nikiri shoyu over red vinegar shari.',
      location: 'Tokyo, Japan',
      likes: 256,
      category: 'Fine Dining',
      status: 'published',
      createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    },
    {
      id: 'post-3',
      author: {
        id: 'user-italian-chef',
        username: 'italian_chef',
        avatar: 'https://i.pravatar.cc/150?u=italian_chef',
      },
      dish: 'Authentic Roman Spaghetti Carbonara',
      image: 'https://images.unsplash.com/photo-1612874742237-6526221588e3?auto=format&fit=crop&q=80&w=800',
      description: 'Cured guanciale rendered crisp, tossed with farm eggs, aged Pecorino Romano, and freshly cracked Tellicherry black pepper.',
      location: 'Rome, Italy',
      likes: 312,
      category: 'Traditional',
      status: 'published',
      createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
    {
      id: 'post-4',
      author: {
        id: 'user-sushi-lover',
        username: 'sushi_lover',
        avatar: 'https://i.pravatar.cc/150?u=sushi_lover',
      },
      dish: 'Mexico City Birria Street Tacos',
      image: 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?auto=format&fit=crop&q=80&w=800',
      description: 'Tender braised beef folded in crispy chili-dipped corn tortillas served with a cup of piping hot consommé for dipping.',
      location: 'Mexico City, Mexico',
      likes: 420,
      category: 'Street Food',
      status: 'published',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
  ];

  // Seed Kuji prize configurations
  const initialKujiPrizes: KujiPrizeConfig[] = [
    {
      id: 'kuji-500-s',
      budgetTier: '500',
      name: 'Kurobuta Pork Cutlet Onigiri Feast',
      jpName: '黒豚カツおにぎり極み膳',
      rarity: 'S',
      price: '¥500',
      count: 3,
      emoji: '🍙',
      description: 'Crispy deep-fried premium Kagoshima black pork folded into golden sesame Koshihikari rice.',
      weight: 10,
      isActive: true,
    },
    {
      id: 'kuji-500-a',
      budgetTier: '500',
      name: 'Artisan Tamagoyaki & Karaage Bento',
      jpName: '築地玉子焼き唐揚げ弁当',
      rarity: 'A',
      price: '¥480',
      count: 8,
      emoji: '🍱',
      description: 'Tsukiji sweet rolled omelet paired with twice-fried ginger-soy chicken tenders.',
      weight: 25,
      isActive: true,
    },
    {
      id: 'kuji-1000-s',
      budgetTier: '1000',
      name: 'Truffle Oil Chashu Tonkotsu Deluxe',
      jpName: 'トリュフ香る特製チャーシュー豚骨',
      rarity: 'S',
      price: '¥1,000',
      count: 4,
      emoji: '🍜',
      description: '24-hour rich pork bone broth infused with black truffle oil and 4 thick seared chashu slices.',
      weight: 10,
      isActive: true,
    },
    {
      id: 'kuji-1000-a',
      budgetTier: '1000',
      name: 'Crispy Iberico Katsu Curry Grand Bowl',
      jpName: '極上ロースカツ熟成カレー',
      rarity: 'A',
      price: '¥980',
      count: 10,
      emoji: '🍛',
      description: 'Golden panko-crusted pork cutlet bathed in aromatic slow-cooked spice curry.',
      weight: 25,
      isActive: true,
    },
    {
      id: 'kuji-3000-s',
      budgetTier: '3000',
      name: 'A5 Miyazaki Wagyu Yakiniku Platter',
      jpName: 'A5宮崎牛極上焼肉三昧コース',
      rarity: 'S',
      price: '¥3,000',
      count: 2,
      emoji: '🥩',
      description: 'Melt-in-your-mouth BMS10 marbled beef short ribs and ribeye with pink Himalayan salt.',
      weight: 10,
      isActive: true,
    },
    {
      id: 'kuji-5000-s',
      budgetTier: '5000',
      name: 'Legendary Kobe Beef & Truffle Kaiseki',
      jpName: '幻の神戸牛＆極上懐石フルコース',
      rarity: 'S',
      price: '¥5,000',
      count: 1,
      emoji: '👑',
      description: 'The pinnacle of Japanese culinary art: Certified Kobe Beef Teppanyaki and seasonal matsutake.',
      weight: 8,
      isActive: true,
    },
  ];

  // Seed sample initial audit logs
  const initialAuditLogs: AuditLogEntry[] = [
    {
      id: 'audit-boot-1',
      timestamp: new Date(Date.now() - 86400000).toISOString(),
      adminId: 'user-admin-root',
      adminUsername: 'admin',
      action: 'SYSTEM_BOOTSTRAP',
      targetType: 'settings',
      details: 'SAVORU Core Database initialized with primary admin credentials and seed data.',
    },
  ];

  // Seed initial sample AI telemetry logs
  const initialAiLogs: AILogEntry[] = [
    {
      id: 'ai-log-1',
      timestamp: new Date(Date.now() - 3600000).toISOString(),
      promptSnippet: 'What makes authentic Japanese Tonkotsu ramen broth so rich?',
      model: 'gemini-3.8-flash',
      status: 'success',
      latencyMs: 840,
      tokensUsed: 312,
      estimatedCostUsd: 0.000047,
    },
    {
      id: 'ai-log-2',
      timestamp: new Date(Date.now() - 1800000).toISOString(),
      promptSnippet: 'Tell me about traditional Nepali Momos and tomato achar',
      model: 'gemini-3.8-flash',
      status: 'success',
      latencyMs: 720,
      tokensUsed: 280,
      estimatedCostUsd: 0.000042,
    },
    {
      id: 'ai-log-3',
      timestamp: new Date(Date.now() - 600000).toISOString(),
      promptSnippet: 'Top Street Food Spots in Osaka',
      model: 'gemini-3.8-flash',
      status: 'success',
      latencyMs: 910,
      tokensUsed: 350,
      estimatedCostUsd: 0.000052,
    },
  ];

  return {
    users: [initialAdmin, ...demoUsers].map((u) => ({
      ...u,
      name: u.name || u.username,
      rewardPoints: u.rewardPoints ?? 0,
      reservedPoints: u.reservedPoints ?? 0,
      rewardedPostIds: u.rewardedPostIds || [],
      subscription: u.subscription || {
        tier: u.role === 'admin' || u.role === 'super_admin' ? ('premium' as const) : ('free' as const),
        plan: u.role === 'admin' || u.role === 'super_admin' ? ('lifetime' as const) : null,
        status: 'active' as const,
        startedAt: u.createdAt,
        expiresAt: null,
      },
      usage: u.usage || {
        kujiUses: 0,
        aiUses: 0,
        plannerUses: 0,
        monthlyPostCounts: {},
      },
    })),
    posts: initialPosts.map((p) => ({
      ...p,
      hashtags: p.hashtags || [],
      media: p.media || [{ id: `m-${p.id}`, url: p.image, mediaType: 'image' as const }],
    })),
    likes: [],
    comments: [
      {
        id: 'cmt-seed-1',
        postId: 'post-1',
        userId: 'user-sushi-lover',
        username: 'sushi_lover',
        userAvatar: 'https://i.pravatar.cc/150?u=sushi_lover',
        parentId: null,
        text: 'That roasted tomato-sesame achar looks incredible! Adding Kathmandu to my food map.',
        status: 'visible',
        createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
      },
    ],
    follows: [],
    notifications: [],
    reports: [],
    mediaFiles: [],
    categories: DEFAULT_CATEGORIES,
    events: DEFAULT_EVENTS,
    eventRegistrations: [],
    qaItems: DEFAULT_QA_ITEMS,
    announcements: DEFAULT_ANNOUNCEMENTS,
    kujiPrizes: initialKujiPrizes,
    mealPlans: [],
    aiLogs: initialAiLogs,
    auditLogs: initialAuditLogs,
    payments: [],
    pointTransactions: [],
    pointReservations: [],
    settings: DEFAULT_SETTINGS,
  };
}

class DatabaseStore {
  private data: DatabaseSchema;
  private pgLoadPromise: Promise<void> | null = null;
  private pgInitialized = false;

  constructor() {
    this.data = this.load();
  }

  public async ensureLoaded(): Promise<void> {
    if (!isCloudSqlConfigured()) return;
    if (this.pgInitialized) return;
    if (!this.pgLoadPromise) {
      this.pgLoadPromise = (async () => {
        const pgData = await pgSync.loadOrBootstrap(() => this.data, DEFAULT_SETTINGS);
        if (pgData) {
          this.data = pgData;
          this.pgInitialized = true;
        }
      })().catch((err) => {
        this.pgLoadPromise = null;
        throw err;
      });
    }
    await this.pgLoadPromise;
  }

  public async flush(): Promise<void> {
    await pgSync.flush();
  }

  public async findOrFetchUserById(id: string): Promise<User | undefined> {
    const local = this.getUserById(id);
    if (local) return local;
    const remote = await pgSync.fetchUserById(id);
    if (remote) {
      this.data.users.unshift(remote);
      return remote;
    }
    return undefined;
  }

  public async findOrFetchUserByEmailOrUsername(identifier: string): Promise<User | undefined> {
    const local = this.getUserByEmailOrUsername(identifier);
    if (local) return local;
    const remote = await pgSync.fetchUserByEmailOrUsername(identifier);
    if (remote) {
      this.data.users.unshift(remote);
      return remote;
    }
    return undefined;
  }

  public async upsertGoogleUser(params: {
    uid: string;
    email: string;
    name?: string;
    avatar?: string;
  }): Promise<User> {
    await this.ensureLoaded();
    const cleanEmail = params.email.trim().toLowerCase();
    let existing =
      this.data.users.find((u) => u.firebaseUid === params.uid) ||
      (await pgSync.fetchUserByFirebaseUid(params.uid)) ||
      (await this.findOrFetchUserByEmailOrUsername(cleanEmail));

    if (existing) {
      const updates: Partial<User> = {
        firebaseUid: existing.firebaseUid || params.uid,
        lastLoginAt: new Date().toISOString(),
      };
      if (existing.status === 'pending') {
        updates.status = 'approved';
        updates.isApproved = true;
        updates.approvedBy = existing.approvedBy || 'auto';
        updates.approvedAt = existing.approvedAt || new Date().toISOString();
      }
      const updated = this.updateUser(existing.id, updates) || existing;
      return updated;
    }

    const baseUsername = (cleanEmail.split('@')[0] || 'savoru_user')
      .replace(/[^a-z0-9_.-]/gi, '_')
      .toLowerCase()
      .slice(0, 22);
    let candidate = baseUsername.length >= 3 ? baseUsername : `user_${baseUsername}`;
    let suffix = 1;
    while (this.getUserByEmailOrUsername(candidate)) {
      candidate = `${baseUsername.slice(0, 18)}_${suffix++}`;
    }

    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
    const newUser: User = {
      id: `user-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      firebaseUid: params.uid,
      name: params.name?.trim() || candidate,
      username: candidate,
      email: cleanEmail,
      passwordHash: hash,
      salt,
      role: 'user',
      status: 'approved',
      isApproved: true,
      approvedBy: 'google-oauth',
      approvedAt: now,
      country: 'Global',
      bio: '',
      createdAt: now,
      lastLoginAt: now,
      avatar:
        params.avatar || `https://i.pravatar.cc/150?u=${encodeURIComponent(candidate)}`,
      rewardPoints: 0,
      reservedPoints: 0,
      rewardedPostIds: [],
      subscription: {
        tier: 'free',
        plan: null,
        status: 'active',
        startedAt: now,
        expiresAt: null,
      },
      usage: {
        kujiUses: 0,
        aiUses: 0,
        plannerUses: 0,
        monthlyPostCounts: {},
      },
    };
    this.addUser(newUser);
    return newUser;
  }

  private load(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      if (fs.existsSync(DB_FILE)) {
        const fileContent = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(fileContent);

        // Migrate and backfill users with subscription, usage, RBAC, and reward points structures
        const migratedUsers = (parsed.users || []).map((u: User) => {
          const resolvedRole: UserRole =
            u.id === 'user-admin-root' && u.role === 'admin'
              ? 'super_admin'
              : (u.role as UserRole) || 'user';

          const isAdmin = resolvedRole === 'admin' || resolvedRole === 'super_admin';

          const sub = u.subscription || {
            tier: isAdmin ? ('premium' as const) : ('free' as const),
            plan: isAdmin ? ('lifetime' as const) : null,
            status: 'active' as const,
            startedAt: u.createdAt,
            expiresAt: null,
          };

          const usage = u.usage || {
            kujiUses: 0,
            aiUses: 0,
            plannerUses: 0,
            monthlyPostCounts: {},
          };

          // Check if subscription has expired
          if (sub.tier === 'premium' && sub.expiresAt) {
            const expTime = new Date(sub.expiresAt).getTime();
            if (!isNaN(expTime) && expTime < Date.now()) {
              sub.tier = 'free';
              sub.status = 'expired';
            }
          }

          const resolvedStatus: UserStatus =
            u.status === 'pending' ? 'approved' : u.status || 'approved';

          return {
            ...u,
            name: u.name || u.username,
            role: resolvedRole,
            status: resolvedStatus,
            isApproved: isUserApprovedStatus(resolvedStatus),
            ...(u.status === 'pending'
              ? {
                  approvedBy: u.approvedBy || 'auto-migration',
                  approvedAt: u.approvedAt || new Date().toISOString(),
                }
              : {}),
            rewardPoints: typeof u.rewardPoints === 'number' ? Math.max(0, Math.floor(u.rewardPoints)) : 0,
            reservedPoints: typeof u.reservedPoints === 'number' ? Math.max(0, Math.floor(u.reservedPoints)) : 0,
            rewardedPostIds: Array.isArray(u.rewardedPostIds) ? u.rewardedPostIds : [],
            subscription: sub,
            usage,
          };
        });

        const migratedPosts = (parsed.posts || []).map((p: PostItem) => ({
          ...p,
          hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
          media:
            Array.isArray(p.media) && p.media.length > 0
              ? p.media
              : p.videoUrl
              ? [{ id: `m-${p.id}`, url: p.videoUrl, mediaType: 'video' as const }]
              : p.image
              ? [{ id: `m-${p.id}`, url: p.image, mediaType: 'image' as const }]
              : [],
        }));

        const validPostIds = new Set(migratedPosts.map((p: PostItem) => p.id));
        const seenLikeKeys = new Set<string>();
        const deduplicatedLikes: PostLike[] = [];
        for (const like of Array.isArray(parsed.likes) ? parsed.likes : []) {
          if (!like || !like.postId || !like.userId || !validPostIds.has(like.postId)) continue;
          const uniqueKey = `${like.userId}::${like.postId}`;
          if (seenLikeKeys.has(uniqueKey)) continue;
          seenLikeKeys.add(uniqueKey);
          deduplicatedLikes.push({
            ...like,
            id: like.id || `like-${crypto.randomUUID()}`,
            createdAt: like.createdAt || new Date().toISOString(),
          });
        }

        // Ensure all required collections exist
        return {
          users: migratedUsers,
          posts: migratedPosts,
          likes: deduplicatedLikes,
          comments: Array.isArray(parsed.comments) ? parsed.comments : [],
          follows: Array.isArray(parsed.follows) ? parsed.follows : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
          mediaFiles: Array.isArray(parsed.mediaFiles) ? parsed.mediaFiles : [],
          categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : DEFAULT_CATEGORIES,
          events: Array.isArray(parsed.events) && parsed.events.length > 0 ? parsed.events : DEFAULT_EVENTS,
          eventRegistrations: Array.isArray(parsed.eventRegistrations) ? parsed.eventRegistrations : [],
          qaItems: Array.isArray(parsed.qaItems) && parsed.qaItems.length > 0 ? parsed.qaItems : DEFAULT_QA_ITEMS,
          announcements: Array.isArray(parsed.announcements) ? parsed.announcements : DEFAULT_ANNOUNCEMENTS,
          kujiPrizes: parsed.kujiPrizes || [],
          mealPlans: Array.isArray(parsed.mealPlans) ? parsed.mealPlans : [],
          aiLogs: parsed.aiLogs || [],
          auditLogs: parsed.auditLogs || [],
          payments: parsed.payments || [],
          pointTransactions: parsed.pointTransactions || [],
          pointReservations: parsed.pointReservations || [],
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.settings || {}),
            requireRegistrationApproval: false,
          },
        };
      }
    } catch (err) {
      console.error('Error loading local database snapshot:', err);
      // Protect corrupt file with a timestamped backup instead of silently overwriting
      try {
        if (fs.existsSync(DB_FILE)) {
          const backupPath = `${DB_FILE}.corrupt.${Date.now()}.bak`;
          fs.copyFileSync(DB_FILE, backupPath);
        }
      } catch {}
    }

    const initial = createInitialDatabase();
    if (!fs.existsSync(DB_FILE) && !isCloudSqlConfigured()) {
      this.saveDirect(initial);
    }
    return initial;
  }

  private saveDirect(dataToSave: DatabaseSchema): void {
    if (isCloudSqlConfigured()) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${DB_FILE}.tmp.${Date.now()}`;
      fs.writeFileSync(tmpPath, JSON.stringify(dataToSave, null, 2), 'utf-8');
      fs.renameSync(tmpPath, DB_FILE);
    } catch (err) {
      console.error('Failed to atomically save database:', err);
    }
  }

  public save(): void {
    this.saveDirect(this.data);
  }

  public getUsers(): User[] {
    return this.data.users;
  }

  public getUserById(id: string): User | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public getUserByEmailOrUsername(identifier: string): User | undefined {
    const clean = identifier.toLowerCase().trim();
    return this.data.users.find(
      (u) => u.email.toLowerCase() === clean || u.username.toLowerCase() === clean
    );
  }

  public getUserByUsername(username: string): User | undefined {
    const clean = username.toLowerCase().trim();
    return this.data.users.find((u) => u.username.toLowerCase() === clean);
  }

  public addUser(user: User): void {
    const normalized: User = {
      ...user,
      name: user.name || user.username,
      preferredLanguage: user.preferredLanguage || 'en',
      isApproved: typeof user.isApproved === 'boolean' ? user.isApproved : isUserApprovedStatus(user.status),
      rewardPoints: user.rewardPoints ?? 0,
      reservedPoints: user.reservedPoints ?? 0,
      rewardedPostIds: user.rewardedPostIds || [],
      subscription: user.subscription || {
        tier: user.role === 'admin' || user.role === 'super_admin' ? 'premium' : 'free',
        plan: user.role === 'admin' || user.role === 'super_admin' ? 'lifetime' : null,
        status: 'active',
        startedAt: user.createdAt,
        expiresAt: null,
      },
      usage: user.usage || {
        kujiUses: 0,
        aiUses: 0,
        plannerUses: 0,
        monthlyPostCounts: {},
      },
    };
    this.data.users.unshift(normalized);
    pgSync.persistUser(normalized);
    this.save();
  }

  public updateUser(id: string, updates: Partial<User>): User | null {
    const idx = this.data.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    this.data.users[idx] = { ...this.data.users[idx], ...updates };
    pgSync.persistUser(this.data.users[idx]);
    this.save();
    return this.data.users[idx];
  }

  public getActiveUsers(): User[] {
    return this.data.users.filter((u) => !isUserDeleted(u));
  }

  public getDeletedUsers(): User[] {
    return this.data.users
      .filter((u) => isUserDeleted(u))
      .sort((a, b) => new Date(b.deletedAt || b.createdAt).getTime() - new Date(a.deletedAt || a.createdAt).getTime());
  }

  public deleteUser(id: string): boolean {
    const initialLen = this.data.users.length;
    this.data.users = this.data.users.filter((u) => u.id !== id);
    if (this.data.users.length !== initialLen) {
      pgSync.removeUser(id);
      this.save();
      return true;
    }
    return false;
  }

  public softDeleteUser(
    id: string,
    admin?: { id: string; username: string }
  ): { user: User; affectedPostsCount: number } | null {
    const user = this.getUserById(id);
    if (!user) return null;
    if (isUserDeleted(user)) {
      return { user, affectedPostsCount: 0 };
    }
    const now = new Date().toISOString();
    const actorName = admin?.username || 'admin';
    const preStatus: UserStatus = user.status === 'deleted' ? 'approved' : user.status;

    user.preDeleteStatus = preStatus;
    user.status = 'deleted';
    user.isApproved = false;
    user.deletedAt = now;
    user.deletedBy = actorName;
    pgSync.persistUser(user);

    let affectedPostsCount = 0;
    for (const post of this.data.posts) {
      if (post.author.id === id) {
        if (!post.deletedAt) {
          post.preDeleteStatus = post.status;
          post.deletedAt = now;
          post.deletedBy = actorName;
          post.deletedScope = 'account';
          affectedPostsCount++;
          pgSync.persistPost(post);
        }
        // IMPORTANT: Posts already individually deleted (`deletedScope === 'post'`) keep their 'post' scope
      }
    }

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'USER_SOFT_DELETED',
        targetType: 'user',
        targetId: user.id,
        details: `Moved @${user.username} to Deleted Accounts trash (hid ${affectedPostsCount} active posts)`,
      });
    }

    this.save();
    return { user, affectedPostsCount };
  }

  public restoreUser(
    id: string,
    admin?: { id: string; username: string }
  ): { user: User; restoredPostsCount: number; keptDeletedPostsCount: number } | null {
    const user = this.getUserById(id);
    if (!user) return null;
    if (!isUserDeleted(user)) {
      return { user, restoredPostsCount: 0, keptDeletedPostsCount: 0 };
    }

    const restoredStatus: UserStatus =
      user.preDeleteStatus && user.preDeleteStatus !== 'deleted' && user.preDeleteStatus !== 'pending'
        ? user.preDeleteStatus
        : 'approved';

    user.status = restoredStatus;
    user.isApproved = isUserApprovedStatus(restoredStatus);
    user.deletedAt = undefined;
    user.deletedBy = undefined;
    user.preDeleteStatus = undefined;
    pgSync.persistUser(user);

    let restoredPostsCount = 0;
    let keptDeletedPostsCount = 0;
    for (const post of this.data.posts) {
      if (post.author.id === id && post.deletedAt) {
        if (post.deletedScope === 'post') {
          // Rule: individually deleted posts prior to account deletion stay in Deleted Posts
          keptDeletedPostsCount++;
          continue;
        }
        post.status = post.preDeleteStatus || 'published';
        post.deletedAt = undefined;
        post.deletedBy = undefined;
        post.deletedScope = undefined;
        post.preDeleteStatus = undefined;
        restoredPostsCount++;
        pgSync.persistPost(post);
      }
    }

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'USER_RESTORED',
        targetType: 'user',
        targetId: user.id,
        details: `Restored @${user.username} (${restoredPostsCount} posts restored, ${keptDeletedPostsCount} individually deleted posts kept in trash)`,
      });
    }

    this.save();
    return { user, restoredPostsCount, keptDeletedPostsCount };
  }

  public permanentlyDeleteUser(
    id: string,
    admin?: { id: string; username: string }
  ): { deletedPostsCount: number; username: string } | null {
    const user = this.getUserById(id);
    if (!user) return null;

    const userPosts = this.data.posts.filter((p) => p.author.id === id);
    const userPostIdSet = new Set(userPosts.map((p) => p.id));

    for (const p of userPosts) {
      this.cleanupUnusedMediaForPost(p, userPostIdSet);
    }

    this.data.posts = this.data.posts.filter((p) => p.author.id !== id);
    this.data.likes = (this.data.likes || []).filter(
      (l) => l.userId !== id && !userPostIdSet.has(l.postId)
    );
    this.data.comments = (this.data.comments || []).filter(
      (c) => c.userId !== id && !userPostIdSet.has(c.postId)
    );
    this.data.follows = (this.data.follows || []).filter(
      (f) => f.followerId !== id && f.followingId !== id
    );
    this.data.notifications = (this.data.notifications || []).filter((n) => n.userId !== id);
    this.data.eventRegistrations = (this.data.eventRegistrations || []).filter((r) => r.userId !== id);
    this.data.mealPlans = (this.data.mealPlans || []).filter((mp) => mp.userId !== id);
    this.data.users = this.data.users.filter((u) => u.id !== id);

    pgSync.removeUser(id);

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'USER_PERMANENTLY_DELETED',
        targetType: 'user',
        targetId: id,
        details: `Permanently deleted account @${user.username} (${user.email}) and ${userPosts.length} posts`,
      });
    }

    this.save();
    return { deletedPostsCount: userPosts.length, username: user.username };
  }

  public isPostPubliclyVisible(post?: PostItem | null): boolean {
    if (!post || isPostDeleted(post) || post.status !== 'published') return false;
    const author = this.getUserById(post.author.id);
    if (author) {
      if (isUserDeleted(author)) return false;
      if (!isUserApprovedStatus(author.status)) return false;
    }
    return true;
  }

  public getPosts(): PostItem[] {
    return this.data.posts;
  }

  public getActivePosts(): PostItem[] {
    return this.data.posts.filter((p) => !isPostDeleted(p));
  }

  public getDeletedPosts(): PostItem[] {
    return this.data.posts
      .filter((p) => isPostDeleted(p))
      .sort((a, b) => new Date(b.deletedAt || b.createdAt).getTime() - new Date(a.deletedAt || a.createdAt).getTime());
  }

  public addPost(post: PostItem): void {
    this.data.posts.unshift(post);
    pgSync.persistPost(post);
    this.save();
  }

  public updatePost(id: string, updates: Partial<PostItem>): PostItem | null {
    const idx = this.data.posts.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    this.data.posts[idx] = { ...this.data.posts[idx], ...updates };
    pgSync.persistPost(this.data.posts[idx]);
    this.save();
    return this.data.posts[idx];
  }

  public softDeletePost(
    id: string,
    admin?: { id: string; username: string },
    scope: 'post' | 'account' = 'post'
  ): PostItem | null {
    const post = this.getPostById(id);
    if (!post) return null;
    if (post.deletedAt) {
      if (scope === 'post' && post.deletedScope !== 'post') {
        post.deletedScope = 'post';
        pgSync.persistPost(post);
        this.save();
      }
      return post;
    }

    const now = new Date().toISOString();
    post.preDeleteStatus = post.status;
    post.deletedAt = now;
    post.deletedBy = admin?.username || 'admin';
    post.deletedScope = scope;
    pgSync.persistPost(post);

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'POST_SOFT_DELETED',
        targetType: 'post',
        targetId: post.id,
        details: `Moved post "${post.dish}" (${post.id}) by @${post.author.username} to Deleted Posts trash`,
      });
    }

    this.save();
    return post;
  }

  public restorePost(
    id: string,
    admin?: { id: string; username: string }
  ): { restored?: PostItem; error?: string; code?: string } {
    const post = this.getPostById(id);
    if (!post) return { error: 'Deleted post not found.', code: 'NOT_FOUND' };
    if (!post.deletedAt) return { restored: post };

    const author = this.getUserById(post.author.id);
    if (author && isUserDeleted(author)) {
      return {
        error: `Cannot restore post while creator account @${author.username} is in Deleted Accounts. Restore @${author.username} first.`,
        code: 'AUTHOR_DELETED',
      };
    }

    post.status = post.preDeleteStatus || 'published';
    post.deletedAt = undefined;
    post.deletedBy = undefined;
    post.deletedScope = undefined;
    post.preDeleteStatus = undefined;
    pgSync.persistPost(post);

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'POST_RESTORED',
        targetType: 'post',
        targetId: post.id,
        details: `Restored post "${post.dish}" (${post.id}) by @${post.author.username}`,
      });
    }

    this.save();
    return { restored: post };
  }

  private isMediaUrlReferenced(url: string, excludePostIds: Set<string>): boolean {
    if (!url || !url.startsWith('/uploads/')) return false;
    for (const p of this.data.posts) {
      if (excludePostIds.has(p.id)) continue;
      if (p.image === url || p.videoUrl === url) return true;
      if (Array.isArray(p.media) && p.media.some((m) => m.url === url || m.thumbnailUrl === url)) {
        return true;
      }
    }
    for (const k of this.data.kujiPrizes || []) {
      if (k.image === url) return true;
    }
    for (const e of this.data.events || []) {
      if (e.image === url) return true;
    }
    return false;
  }

  public cleanupUnusedMediaUrls(urls: Iterable<string>, excludePostId?: string): void {
    const excluded = excludePostId ? new Set([excludePostId]) : new Set<string>();
    for (const url of urls) {
      if (url && url.startsWith('/uploads/') && !this.isMediaUrlReferenced(url, excluded)) {
        deleteStoredMedia(url);
        this.data.mediaFiles = (this.data.mediaFiles || []).filter((mf) => mf.url !== url);
        pgSync.removeMediaFileByUrl(url);
      }
    }
  }

  public cleanupUnusedMediaForPost(post: PostItem, excludePostIds?: Set<string>): void {
    const excluded = excludePostIds ? new Set(excludePostIds) : new Set<string>();
    excluded.add(post.id);

    const urls = new Set<string>();
    if (post.image) urls.add(post.image);
    if (post.videoUrl) urls.add(post.videoUrl);
    if (Array.isArray(post.media)) {
      for (const m of post.media) {
        if (m.url) urls.add(m.url);
        if (m.thumbnailUrl) urls.add(m.thumbnailUrl);
      }
    }

    for (const url of urls) {
      if (url.startsWith('/uploads/') && !this.isMediaUrlReferenced(url, excluded)) {
        deleteStoredMedia(url);
        this.data.mediaFiles = (this.data.mediaFiles || []).filter((mf) => mf.url !== url);
        pgSync.removeMediaFileByUrl(url);
      }
    }
  }

  public deletePost(id: string): boolean {
    const existing = this.getPostById(id);
    if (!existing) return false;
    this.cleanupUnusedMediaForPost(existing);
    this.data.posts = this.data.posts.filter((p) => p.id !== id);
    this.data.likes = (this.data.likes || []).filter((l) => l.postId !== id);
    this.data.comments = (this.data.comments || []).filter((c) => c.postId !== id);
    pgSync.removePost(id);
    this.save();
    return true;
  }

  public permanentlyDeletePost(id: string, admin?: { id: string; username: string }): boolean {
    const existing = this.getPostById(id);
    if (!existing) return false;
    this.cleanupUnusedMediaForPost(existing);
    this.data.posts = this.data.posts.filter((p) => p.id !== id);
    this.data.likes = (this.data.likes || []).filter((l) => l.postId !== id);
    this.data.comments = (this.data.comments || []).filter((c) => c.postId !== id);
    pgSync.removePost(id);

    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'POST_PERMANENTLY_DELETED',
        targetType: 'post',
        targetId: id,
        details: `Permanently deleted post "${existing.dish}" (${id}) by @${existing.author.username}`,
      });
    }

    this.save();
    return true;
  }

  public getKujiPrizes(): KujiPrizeConfig[] {
    return this.data.kujiPrizes;
  }

  public createKujiPrize(input: Partial<KujiPrizeConfig>, admin?: { id: string; username: string }): KujiPrizeConfig {
    const now = new Date().toISOString();
    const budgetNumeric = String(input.budgetTier || '1000').replace(/[^\d]/g, '') || '1000';
    const created: KujiPrizeConfig = {
      id: input.id || `kuji-${budgetNumeric}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      budgetTier: budgetNumeric,
      name: String(input.name || 'Japanese Dish').trim(),
      jpName: String(input.jpName || input.name || '和食').trim(),
      rarity: (['S', 'A', 'B', 'C'].includes(String(input.rarity)) ? input.rarity : 'A') as KujiPrizeConfig['rarity'],
      price: String(input.price || `¥${Number(budgetNumeric).toLocaleString()}`).trim(),
      count: Math.max(0, Math.floor(Number(input.count ?? 50))),
      emoji: String(input.emoji || '🍱').trim() || '🍱',
      image: typeof input.image === 'string' ? input.image.trim() : '',
      category: typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Japanese',
      description: String(input.description || '').trim(),
      weight: Math.max(1, Math.floor(Number(input.weight ?? 20))),
      isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
      createdAt: now,
      updatedAt: now,
    };
    this.data.kujiPrizes.unshift(created);
    pgSync.persistKujiPrize(created);
    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'KUJI_DISH_CREATED',
        targetType: 'kuji',
        targetId: created.id,
        details: `Created Food Kuji dish "${created.name}" (Tier ¥${created.budgetTier}, Rarity ${created.rarity})`,
      });
    }
    this.save();
    return created;
  }

  public updateKujiPrize(id: string, updates: Partial<KujiPrizeConfig>): KujiPrizeConfig | null {
    const idx = this.data.kujiPrizes.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const prev = this.data.kujiPrizes[idx];
    const nextBudget = updates.budgetTier !== undefined
      ? String(updates.budgetTier).replace(/[^\d]/g, '') || prev.budgetTier
      : prev.budgetTier;
    const next: KujiPrizeConfig = {
      ...prev,
      ...updates,
      budgetTier: nextBudget,
      updatedAt: new Date().toISOString(),
    };
    if (prev.image && next.image !== prev.image && prev.image.startsWith('/uploads/')) {
      const stillUsed =
        this.data.kujiPrizes.some((k) => k.id !== id && k.image === prev.image) ||
        this.data.posts.some((p) => p.image === prev.image || (p.media || []).some((m) => m.url === prev.image));
      if (!stillUsed) {
        deleteStoredMedia(prev.image);
      }
    }
    this.data.kujiPrizes[idx] = next;
    pgSync.persistKujiPrize(next);
    this.save();
    return next;
  }

  public deleteKujiPrize(id: string, admin?: { id: string; username: string }): boolean {
    const idx = this.data.kujiPrizes.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    const target = this.data.kujiPrizes[idx];
    this.data.kujiPrizes.splice(idx, 1);
    if (target.image && target.image.startsWith('/uploads/')) {
      const stillUsed =
        this.data.kujiPrizes.some((k) => k.image === target.image) ||
        this.data.posts.some((p) => p.image === target.image || (p.media || []).some((m) => m.url === target.image));
      if (!stillUsed) {
        deleteStoredMedia(target.image);
      }
    }
    pgSync.removeKujiPrize(id);
    if (admin) {
      this.addAuditLog({
        adminId: admin.id,
        adminUsername: admin.username,
        action: 'KUJI_DISH_DELETED',
        targetType: 'kuji',
        targetId: id,
        details: `Deleted Food Kuji dish "${target.name}" (${id})`,
      });
    }
    this.save();
    return true;
  }

  // ==========================================
  // MEAL PLANNER (WEEKLY CALENDAR PERSISTENCE)
  // ==========================================

  public getMealPlanForWeek(userId: string, weekStartDate: string): MealPlanRecord | null {
    this.data.mealPlans = this.data.mealPlans || [];
    return (
      this.data.mealPlans.find(
        (mp) => mp.userId === userId && mp.weekStartDate === weekStartDate
      ) || null
    );
  }

  public getMealPlansByUser(userId: string): MealPlanRecord[] {
    this.data.mealPlans = this.data.mealPlans || [];
    return this.data.mealPlans
      .filter((mp) => mp.userId === userId)
      .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));
  }

  public upsertMealPlanForWeek(params: {
    userId: string;
    weekStartDate: string;
    weekEndDate: string;
    timezone: string;
    schedule: Record<string, MealPlanEntry[]>;
  }): MealPlanRecord {
    this.data.mealPlans = this.data.mealPlans || [];
    const now = new Date().toISOString();
    const sanitizedSchedule: Record<string, MealPlanEntry[]> = {
      Mon: [],
      Tue: [],
      Wed: [],
      Thu: [],
      Fri: [],
      Sat: [],
      Sun: [],
    };
    for (const dayKey of MEAL_PLAN_DAY_KEYS) {
      const arr = Array.isArray(params.schedule?.[dayKey]) ? params.schedule[dayKey] : [];
      sanitizedSchedule[dayKey] = arr
        .filter((item) => item && typeof item.dish === 'string' && item.dish.trim())
        .slice(0, 24)
        .map((item, idx) => ({
          id: item.id ? String(item.id) : `meal-${Date.now()}-${dayKey}-${idx}`,
          ...(item.postId ? { postId: String(item.postId) } : {}),
          dish: String(item.dish).trim().slice(0, 140),
          ...(item.image ? { image: String(item.image) } : {}),
          ...(item.category ? { category: String(item.category) } : {}),
          ...(item.location ? { location: String(item.location) } : {}),
          ...(item.description ? { description: String(item.description).slice(0, 400) } : {}),
          ...(item.authorId ? { authorId: String(item.authorId) } : {}),
          ...(item.authorUsername ? { authorUsername: String(item.authorUsername) } : {}),
          ...(item.authorName ? { authorName: String(item.authorName) } : {}),
          ...(item.authorAvatar ? { authorAvatar: String(item.authorAvatar) } : {}),
          addedAt: item.addedAt || now,
        }));
    }

    const idx = this.data.mealPlans.findIndex(
      (mp) => mp.userId === params.userId && mp.weekStartDate === params.weekStartDate
    );

    if (idx !== -1) {
      const updated: MealPlanRecord = {
        ...this.data.mealPlans[idx],
        weekEndDate: params.weekEndDate,
        timezone: params.timezone || 'Asia/Tokyo',
        schedule: sanitizedSchedule,
        updatedAt: now,
      };
      this.data.mealPlans[idx] = updated;
      pgSync.persistMealPlan(updated);
      this.save();
      return updated;
    }

    const created: MealPlanRecord = {
      id: `mp-${params.userId}-${params.weekStartDate}`,
      userId: params.userId,
      weekStartDate: params.weekStartDate,
      weekEndDate: params.weekEndDate,
      timezone: params.timezone || 'Asia/Tokyo',
      schedule: sanitizedSchedule,
      createdAt: now,
      updatedAt: now,
    };
    this.data.mealPlans.unshift(created);
    pgSync.persistMealPlan(created);
    this.save();
    return created;
  }

  public deleteMealPlanForWeek(userId: string, weekStartDate: string): boolean {
    this.data.mealPlans = this.data.mealPlans || [];
    const before = this.data.mealPlans.length;
    this.data.mealPlans = this.data.mealPlans.filter(
      (mp) => !(mp.userId === userId && mp.weekStartDate === weekStartDate)
    );
    pgSync.removeMealPlan(userId, weekStartDate);
    if (this.data.mealPlans.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  public getAiLogs(): AILogEntry[] {
    return this.data.aiLogs;
  }

  public addAiLog(entry: Omit<AILogEntry, 'id' | 'timestamp'>): void {
    const log: AILogEntry = {
      id: `ai-log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.data.aiLogs.unshift(log);
    if (this.data.aiLogs.length > 1000) {
      this.data.aiLogs = this.data.aiLogs.slice(0, 1000);
    }
    pgSync.persistAiLog(log);
    this.save();
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.data.auditLogs;
  }

  public addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): void {
    const audit: AuditLogEntry = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.data.auditLogs.unshift(audit);
    if (this.data.auditLogs.length > 1000) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 1000);
    }
    pgSync.persistAuditLog(audit);
    this.save();
  }

  public getSettings(): AppSettings {
    const s = this.data.settings;
    if (!s.defaultModel || s.defaultModel === 'gemini-3.8-flash') {
      return { ...s, defaultModel: DEFAULT_SETTINGS.defaultModel };
    }
    return s;
  }

  public updateSettings(updates: Partial<AppSettings>): AppSettings {
    this.data.settings = { ...this.data.settings, ...updates };
    pgSync.persistSettings(this.data.settings);
    this.save();
    return this.data.settings;
  }

  // ==========================================
  // FREEMIUM & SUBSCRIPTION ENGINE
  // ==========================================

  public getUserSubscriptionStatus(userId: string) {
    this.cleanupExpiredReservations();
    const user = this.getUserById(userId);
    const monthKey = getCurrentMonthKey();

    if (!user) {
      // Guest or unregistered user: standard free defaults
      const guestRemaining = {
        kuji: FREE_LIMITS.kuji,
        ai: FREE_LIMITS.ai,
        planner: FREE_LIMITS.planner,
        post: FREE_LIMITS.post,
      };
      return {
        userId: 'guest',
        role: 'user' as const,
        tier: 'free' as SubscriptionTier,
        plan: null,
        isPremium: false,
        status: 'none' as const,
        expiresAt: null,
        subscription: {
          tier: 'free' as SubscriptionTier,
          plan: null,
          status: 'none' as const,
          isActive: false,
          expiresAt: null,
        },
        rewardPoints: 0,
        reservedPoints: 0,
        availablePoints: 0,
        pointValueJpy: 0,
        pointsConversionRate: { points: 1, yen: POINTS_TO_YEN_RATE },
        limits: FREE_LIMITS,
        usage: {
          kuji: 0,
          ai: 0,
          planner: 0,
          post: 0,
          kujiUses: 0,
          aiUses: 0,
          aiQuestions: 0,
          plannerUses: 0,
          mealPlansCreated: 0,
          monthlyPostCounts: { [monthKey]: 0 },
        },
        currentMonthPosts: 0,
        remaining: guestRemaining,
        remainingUses: guestRemaining,
        isLocked: {
          kuji: false,
          ai: false,
          planner: false,
          post: false,
        },
        currentMonth: monthKey,
      };
    }

    // Initialize usage object if missing
    if (!user.usage) {
      user.usage = {
        kujiUses: 0,
        aiUses: 0,
        plannerUses: 0,
        monthlyPostCounts: {},
      };
    }

    // Initialize subscription object if missing
    const isAdmin = user.role === 'admin' || user.role === 'super_admin';
    if (!user.subscription) {
      user.subscription = {
        tier: isAdmin ? 'premium' : 'free',
        plan: isAdmin ? 'lifetime' : null,
        status: 'active',
        startedAt: user.createdAt,
        expiresAt: null,
      };
    }

    // Check expiration for premium users
    let isPremium = user.subscription.tier === 'premium';
    if (isPremium && user.subscription.expiresAt) {
      const expTime = new Date(user.subscription.expiresAt).getTime();
      if (!isNaN(expTime) && expTime < Date.now()) {
        user.subscription.tier = 'free';
        user.subscription.status = 'expired';
        isPremium = false;
        pgSync.persistUser(user);
        this.save();
      }
    }

    // Admins & Super Admins always have Premium access
    if (isAdmin) {
      isPremium = true;
    }

    const currentMonthlyPosts = user.usage.monthlyPostCounts[monthKey] || 0;
    const rewardPoints = Math.max(0, Math.floor(user.rewardPoints || 0));
    const reservedPoints = Math.max(0, Math.floor(user.reservedPoints || 0));
    const availablePoints = Math.max(0, rewardPoints - reservedPoints);

    const remaining = {
      kuji: isPremium ? 999999 : Math.max(0, FREE_LIMITS.kuji - (user.usage.kujiUses || 0)),
      ai: isPremium ? 999999 : Math.max(0, FREE_LIMITS.ai - (user.usage.aiUses || 0)),
      planner: isPremium ? 999999 : Math.max(0, FREE_LIMITS.planner - (user.usage.plannerUses || 0)),
      post: isPremium ? 999999 : Math.max(0, FREE_LIMITS.post - currentMonthlyPosts),
    };

    return {
      userId: user.id,
      username: user.username,
      role: user.role,
      tier: (isPremium ? 'premium' : 'free') as SubscriptionTier,
      plan: user.subscription.plan,
      isPremium,
      status: user.subscription.status,
      expiresAt: user.subscription.expiresAt || null,
      subscription: {
        tier: (isPremium ? 'premium' : 'free') as SubscriptionTier,
        plan: user.subscription.plan,
        status: user.subscription.status,
        isActive: isPremium,
        expiresAt: user.subscription.expiresAt || null,
      },
      rewardPoints,
      reservedPoints,
      availablePoints,
      pointValueJpy: availablePoints * POINTS_TO_YEN_RATE,
      pointsConversionRate: { points: 1, yen: POINTS_TO_YEN_RATE },
      limits: FREE_LIMITS,
      usage: {
        kuji: user.usage.kujiUses || 0,
        ai: user.usage.aiUses || 0,
        planner: user.usage.plannerUses || 0,
        post: currentMonthlyPosts,
        kujiUses: user.usage.kujiUses || 0,
        aiUses: user.usage.aiUses || 0,
        aiQuestions: user.usage.aiUses || 0,
        plannerUses: user.usage.plannerUses || 0,
        mealPlansCreated: user.usage.plannerUses || 0,
        monthlyPostCounts: user.usage.monthlyPostCounts || {},
      },
      currentMonthPosts: currentMonthlyPosts,
      remaining,
      remainingUses: remaining,
      isLocked: {
        kuji: !isPremium && remaining.kuji <= 0,
        ai: !isPremium && remaining.ai <= 0,
        planner: !isPremium && remaining.planner <= 0,
        post: !isPremium && remaining.post <= 0,
      },
      currentMonth: monthKey,
    };
  }

  public canUseFeature(userId: string, feature: 'kuji' | 'ai' | 'planner' | 'post') {
    const status = this.getUserSubscriptionStatus(userId);
    const currentUsage = status.usage[feature] || 0;
    const limit = FREE_LIMITS[feature];

    if (status.isPremium) {
      return {
        allowed: true,
        feature,
        isPremium: true,
        currentUsage,
        limit,
        remaining: 999999,
        status,
      };
    }

    const remaining = status.remaining[feature];
    if (remaining > 0) {
      return {
        allowed: true,
        feature,
        isPremium: false,
        currentUsage,
        limit,
        remaining,
        status,
      };
    }

    return {
      allowed: false,
      isPremium: false,
      currentUsage,
      limit,
      remaining: 0,
      reason: 'QUOTA_EXCEEDED',
      feature,
      message:
        feature === 'post'
          ? `You have reached your free limit of ${FREE_LIMITS.post} posts for this calendar month. Upgrade to Premium for unlimited publishing or wait until next month.`
          : `You have reached your lifetime limit of ${FREE_LIMITS[feature]} free uses for this feature. Upgrade to Premium for unlimited access!`,
      status,
    };
  }

  public recordFeatureUse(userId: string, feature: 'kuji' | 'ai' | 'planner' | 'post') {
    const check = this.canUseFeature(userId, feature);
    if (!check.allowed) {
      return { success: false, ...check };
    }

    const user = this.getUserById(userId);
    if (!user) {
      return { success: false, reason: 'USER_NOT_FOUND', allowed: false };
    }

    // Ensure usage object exists
    user.usage = user.usage || {
      kujiUses: 0,
      aiUses: 0,
      plannerUses: 0,
      monthlyPostCounts: {},
      lastUsedAt: {},
    };
    user.usage.lastUsedAt = user.usage.lastUsedAt || {};

    const monthKey = getCurrentMonthKey();

    if (feature === 'kuji') {
      user.usage.kujiUses = (user.usage.kujiUses || 0) + 1;
      user.usage.lastUsedAt.kuji = new Date().toISOString();
    } else if (feature === 'ai') {
      user.usage.aiUses = (user.usage.aiUses || 0) + 1;
      user.usage.lastUsedAt.ai = new Date().toISOString();
    } else if (feature === 'planner') {
      user.usage.plannerUses = (user.usage.plannerUses || 0) + 1;
      user.usage.lastUsedAt.planner = new Date().toISOString();
    } else if (feature === 'post') {
      user.usage.monthlyPostCounts = user.usage.monthlyPostCounts || {};
      user.usage.monthlyPostCounts[monthKey] = (user.usage.monthlyPostCounts[monthKey] || 0) + 1;
      user.usage.lastUsedAt.post = new Date().toISOString();
    }

    pgSync.persistUser(user);
    this.save();

    const updatedStatus = this.getUserSubscriptionStatus(userId);
    return {
      success: true,
      allowed: true,
      feature,
      isPremium: updatedStatus.isPremium,
      currentUsage: updatedStatus.usage[feature] || 0,
      limit: FREE_LIMITS[feature],
      remaining: updatedStatus.remaining[feature],
      status: updatedStatus,
    };
  }

  public setUserSubscription(
    userId: string,
    updates: Partial<UserSubscription>,
    adminId?: string
  ): User | null {
    const user = this.getUserById(userId);
    if (!user) return null;

    user.subscription = {
      ...(user.subscription || {
        tier: 'free',
        plan: null,
        status: 'active',
        startedAt: new Date().toISOString(),
      }),
      ...updates,
    };

    pgSync.persistUser(user);
    this.save();

    if (adminId) {
      const admin = this.getUserById(adminId);
      this.addAuditLog({
        adminId,
        adminUsername: admin?.username || 'admin',
        action: updates.tier === 'premium' ? 'SUBSCRIPTION_GRANTED' : 'SUBSCRIPTION_REVOKED',
        targetType: 'user',
        targetId: userId,
        details: `Updated subscription for @${user.username}: tier=${user.subscription.tier}, plan=${user.subscription.plan}, expiresAt=${user.subscription.expiresAt || 'lifetime'}`,
      });
    }

    return user;
  }

  public resetUserUsage(
    userId: string,
    features: Array<'kuji' | 'ai' | 'planner' | 'post' | 'all'> = ['all'],
    adminId?: string
  ): User | null {
    const user = this.getUserById(userId);
    if (!user) return null;

    user.usage = user.usage || {
      kujiUses: 0,
      aiUses: 0,
      plannerUses: 0,
      monthlyPostCounts: {},
    };

    const isAll = features.includes('all');

    if (isAll || features.includes('kuji')) user.usage.kujiUses = 0;
    if (isAll || features.includes('ai')) user.usage.aiUses = 0;
    if (isAll || features.includes('planner')) user.usage.plannerUses = 0;
    if (isAll || features.includes('post')) {
      const monthKey = getCurrentMonthKey();
      user.usage.monthlyPostCounts[monthKey] = 0;
    }

    pgSync.persistUser(user);
    this.save();

    if (adminId) {
      const admin = this.getUserById(adminId);
      this.addAuditLog({
        adminId,
        adminUsername: admin?.username || 'admin',
        action: 'USAGE_COUNTERS_RESET',
        targetType: 'user',
        targetId: userId,
        details: `Reset usage counters for @${user.username} on features: [${features.join(', ')}]`,
      });
    }

    return user;
  }

  public getSubscriptionAnalytics() {
    const users = this.getActiveUsers();
    const monthKey = getCurrentMonthKey();

    let freeCount = 0;
    let premiumCount = 0;
    let expiredCount = 0;

    let totalKujiUsage = 0;
    let totalAiUsage = 0;
    let totalPlannerUsage = 0;
    let totalMonthlyPosts = 0;

    for (const u of users) {
      const status = this.getUserSubscriptionStatus(u.id);
      if (status.isPremium) {
        premiumCount++;
      } else {
        freeCount++;
      }
      if (status.status === 'expired') {
        expiredCount++;
      }

      totalKujiUsage += u.usage?.kujiUses || 0;
      totalAiUsage += u.usage?.aiUses || 0;
      totalPlannerUsage += u.usage?.plannerUses || 0;
      totalMonthlyPosts += u.usage?.monthlyPostCounts?.[monthKey] || 0;
    }

    const totalUsers = users.length;
    const conversionRate = totalUsers > 0 ? Number(((premiumCount / totalUsers) * 100).toFixed(1)) : 0;
    const estimatedMrrJpy = premiumCount * PRICING_PLANS.monthly.finalPriceJpy; // ¥499/mo benchmark
    const estimatedMrrUsd = estimatedMrrJpy; // Keep key backward-compatible with admin UI if referenced

    return {
      totalUsers,
      freeCount,
      premiumCount,
      expiredCount,
      conversionRate,
      estimatedMrrJpy,
      estimatedMrrUsd,
      currentMonth: monthKey,
      featureUsageTotals: {
        kuji: totalKujiUsage,
        ai: totalAiUsage,
        planner: totalPlannerUsage,
        postsThisMonth: totalMonthlyPosts,
      },
    };
  }

  public getPayments(userId?: string): PaymentTransaction[] {
    const all = this.data.payments || [];
    if (userId) {
      return all.filter((p) => p.userId === userId);
    }
    return all;
  }

  public addPayment(tx: PaymentTransaction): void {
    this.data.payments = this.data.payments || [];
    this.data.payments.unshift(tx);
    pgSync.persistPayment(tx);
    this.save();
  }

  // ==========================================
  // REWARD POINTS & ATOMIC CHECKOUT LEDGER
  // ==========================================

  public getPointTransactions(userId?: string): PointTransaction[] {
    const all = this.data.pointTransactions || [];
    if (userId) {
      return all.filter((tx) => tx.userId === userId);
    }
    return all;
  }

  public getPointReservations(userId?: string): PointReservation[] {
    const all = this.data.pointReservations || [];
    if (userId) {
      return all.filter((r) => r.userId === userId);
    }
    return all;
  }

  public getPointReservationById(reservationId: string): PointReservation | undefined {
    return (this.data.pointReservations || []).find((r) => r.id === reservationId);
  }

  public getPointReservationBySessionId(sessionId: string): PointReservation | undefined {
    return (this.data.pointReservations || []).find((r) => r.checkoutSessionId === sessionId);
  }

  public getAvailablePoints(userId: string): number {
    this.cleanupExpiredReservations();
    const user = this.getUserById(userId);
    if (!user) return 0;
    const total = Math.max(0, Math.floor(user.rewardPoints || 0));
    const reserved = Math.max(0, Math.floor(user.reservedPoints || 0));
    return Math.max(0, total - reserved);
  }

  public cleanupExpiredReservations(nowMs = Date.now()): number {
    this.data.pointReservations = this.data.pointReservations || [];
    this.data.pointTransactions = this.data.pointTransactions || [];
    let releasedCount = 0;

    for (const res of this.data.pointReservations) {
      if (res.status !== 'reserved') continue;
      const expMs = new Date(res.expiresAt).getTime();
      if (!isNaN(expMs) && expMs <= nowMs) {
        const user = this.getUserById(res.userId);
        if (user) {
          user.reservedPoints = Math.max(0, (user.reservedPoints || 0) - res.pointsReserved);
          const releaseTx: PointTransaction = {
            id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userId: user.id,
            type: 'release',
            amount: res.pointsReserved,
            yenValue: res.pointsReserved * POINTS_TO_YEN_RATE,
            balanceAfter: Math.max(0, user.rewardPoints || 0),
            reservedAfter: user.reservedPoints,
            referenceId: res.id,
            description: `Restored ${res.pointsReserved.toLocaleString()} reserved points after checkout expiration.`,
            createdAt: new Date(nowMs).toISOString(),
          };
          this.data.pointTransactions.unshift(releaseTx);
          pgSync.persistUser(user);
          pgSync.persistPointTransaction(releaseTx);
        }
        res.status = 'released';
        res.releaseReason = 'expired';
        res.resolvedAt = new Date(nowMs).toISOString();
        pgSync.persistPointReservation(res);
        releasedCount++;
      }
    }

    if (releasedCount > 0) {
      this.save();
    }
    return releasedCount;
  }

  /**
   * Awards exactly 1 point for a newly published post.
   * Strictly prevents duplicate rewards for edits, reposts, or drafts.
   */
  public awardPointsForPost(
    userId: string,
    postId: string
  ): {
    awarded: boolean;
    pointsAwarded: number;
    rewardPoints: number;
    availablePoints: number;
    reason?: string;
  } {
    const user = this.getUserById(userId);
    if (!user) {
      return { awarded: false, pointsAwarded: 0, rewardPoints: 0, availablePoints: 0, reason: 'USER_NOT_FOUND' };
    }

    const post = this.data.posts.find((p) => p.id === postId);
    if (!post) {
      return {
        awarded: false,
        pointsAwarded: 0,
        rewardPoints: user.rewardPoints || 0,
        availablePoints: this.getAvailablePoints(userId),
        reason: 'POST_NOT_FOUND',
      };
    }

    if (post.status !== 'published') {
      return {
        awarded: false,
        pointsAwarded: 0,
        rewardPoints: user.rewardPoints || 0,
        availablePoints: this.getAvailablePoints(userId),
        reason: 'POST_NOT_PUBLISHED',
      };
    }

    if (post.repostOf) {
      return {
        awarded: false,
        pointsAwarded: 0,
        rewardPoints: user.rewardPoints || 0,
        availablePoints: this.getAvailablePoints(userId),
        reason: 'REPOST_NOT_ELIGIBLE',
      };
    }

    user.rewardedPostIds = user.rewardedPostIds || [];
    this.data.pointTransactions = this.data.pointTransactions || [];

    const alreadyRewarded =
      user.rewardedPostIds.includes(postId) ||
      this.data.pointTransactions.some(
        (tx) => tx.userId === userId && tx.type === 'earn_post' && tx.referenceId === postId
      );

    if (alreadyRewarded) {
      return {
        awarded: false,
        pointsAwarded: 0,
        rewardPoints: user.rewardPoints || 0,
        availablePoints: this.getAvailablePoints(userId),
        reason: 'DUPLICATE_POST_REWARD_PREVENTED',
      };
    }

    user.rewardPoints = Math.max(0, Math.floor(user.rewardPoints || 0)) + POST_PUBLISH_REWARD_POINTS;
    user.rewardedPostIds.push(postId);

    const earnTx: PointTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      type: 'earn_post',
      amount: POST_PUBLISH_REWARD_POINTS,
      yenValue: POST_PUBLISH_REWARD_POINTS * POINTS_TO_YEN_RATE,
      balanceAfter: user.rewardPoints,
      reservedAfter: Math.max(0, user.reservedPoints || 0),
      referenceId: postId,
      description: `Earned +${POST_PUBLISH_REWARD_POINTS} pt (¥${POST_PUBLISH_REWARD_POINTS}) for publishing "${post.dish}"`,
      createdAt: new Date().toISOString(),
    };
    this.data.pointTransactions.unshift(earnTx);

    pgSync.persistUser(user);
    pgSync.persistPointTransaction(earnTx);
    this.save();

    return {
      awarded: true,
      pointsAwarded: POST_PUBLISH_REWARD_POINTS,
      rewardPoints: user.rewardPoints,
      availablePoints: this.getAvailablePoints(userId),
    };
  }

  /**
   * Grant/adjust points explicitly (e.g. admin or testing harness - never exposed to unauthenticated callers)
   */
  public grantRewardPoints(userId: string, points: number, reason = 'Manual point credit'): number {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found.');
    const delta = Math.floor(points);
    if (delta <= 0) throw new Error('Points must be positive.');
    user.rewardPoints = Math.max(0, Math.floor(user.rewardPoints || 0)) + delta;
    this.data.pointTransactions = this.data.pointTransactions || [];
    const grantTx: PointTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      type: 'earn_post',
      amount: delta,
      yenValue: delta * POINTS_TO_YEN_RATE,
      balanceAfter: user.rewardPoints,
      reservedAfter: Math.max(0, user.reservedPoints || 0),
      referenceId: `credit-${Date.now()}`,
      description: reason,
      createdAt: new Date().toISOString(),
    };
    this.data.pointTransactions.unshift(grantTx);
    pgSync.persistUser(user);
    pgSync.persistPointTransaction(grantTx);
    this.save();
    return user.rewardPoints;
  }

  /**
   * Synchronizes an already-committed PostgreSQL Daily Quiz point reward transaction into in-memory state.
   */
  public applyQuizRewardSync(params: {
    userId: string;
    newRewardPoints: number;
    transaction: PointTransaction;
    notification?: NotificationItem;
  }): void {
    const user = this.getUserById(params.userId);
    if (user) {
      user.rewardPoints = Math.max(0, Math.floor(params.newRewardPoints));
    }
    this.data.pointTransactions = this.data.pointTransactions || [];
    if (!this.data.pointTransactions.some((t) => t.id === params.transaction.id)) {
      this.data.pointTransactions.unshift(params.transaction);
    }
    if (params.notification) {
      this.data.notifications = this.data.notifications || [];
      if (!this.data.notifications.some((n) => n.id === params.notification!.id)) {
        this.data.notifications.unshift(params.notification);
      }
    }
    this.save();
  }

  /**
   * Full Point Payment: Atomically deducts points, confirms transaction record, and THEN activates Premium.
   */
  public redeemFullPointsForPremium(params: {
    userId: string;
    plan: PremiumPlanKey;
    idempotencyKey?: string;
  }) {
    this.cleanupExpiredReservations();
    const user = this.getUserById(params.userId);
    if (!user) {
      throw new Error('USER_NOT_FOUND');
    }

    if (params.idempotencyKey) {
      const existing = (this.data.payments || []).find(
        (p) => p.userId === params.userId && p.metadata?.idempotencyKey === params.idempotencyKey
      );
      if (existing) {
        return {
          alreadyProcessed: true,
          payment: existing,
          status: this.getUserSubscriptionStatus(params.userId),
        };
      }
    }

    const availablePoints = this.getAvailablePoints(params.userId);
    const quote = calculatePremiumQuote({
      plan: params.plan,
      availablePoints,
      useAllPoints: true,
    });

    if (quote.remainingAmountJpy > 0) {
      throw new Error(
        `Insufficient points for full payment. Need ${quote.discountedPriceJpy.toLocaleString()} points, available: ${availablePoints.toLocaleString()} points.`
      );
    }

    const pointsToDeduct = quote.discountedPriceJpy;
    if ((user.rewardPoints || 0) - (user.reservedPoints || 0) < pointsToDeduct) {
      throw new Error('Insufficient available points.');
    }

    const now = new Date();
    const paymentId = `pay-pts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    // Step 1: Deduct points atomically
    user.rewardPoints = Math.max(0, (user.rewardPoints || 0) - pointsToDeduct);

    // Step 2: Confirm point transaction & payment transaction records
    this.data.pointTransactions = this.data.pointTransactions || [];
    const redeemTx: PointTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      type: 'redeem',
      amount: -pointsToDeduct,
      yenValue: pointsToDeduct * POINTS_TO_YEN_RATE,
      balanceAfter: user.rewardPoints,
      reservedAfter: Math.max(0, user.reservedPoints || 0),
      referenceId: paymentId,
      description: `Redeemed ${pointsToDeduct.toLocaleString()} points (¥${pointsToDeduct.toLocaleString()}) for full ${quote.planName} purchase`,
      createdAt: now.toISOString(),
    };
    this.data.pointTransactions.unshift(redeemTx);

    const paymentTx: PaymentTransaction = {
      id: paymentId,
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      amount: 0,
      currency: 'jpy',
      plan: params.plan,
      provider: 'points',
      paymentMethod: 'points',
      status: 'succeeded',
      createdAt: now.toISOString(),
      originalPriceJpy: quote.originalPriceJpy,
      discountAmountJpy: quote.discountAmountJpy,
      pointsRedeemed: pointsToDeduct,
      pointsDiscountJpy: quote.pointsDiscountJpy,
      metadata: params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined,
    };

    this.data.payments = this.data.payments || [];
    this.data.payments.unshift(paymentTx);

    // Step 3: Activate Premium ONLY after point deduction and transaction record creation succeed
    const expiresAt = this.computeNextExpirationDate(user, params.plan, now);
    user.subscription = {
      ...(user.subscription || { startedAt: now.toISOString() }),
      tier: 'premium',
      plan: params.plan,
      status: 'active',
      isActive: true,
      startedAt: user.subscription?.startedAt || now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      updatedAt: now.toISOString(),
    };

    pgSync.persistUser(user);
    pgSync.persistPointTransaction(redeemTx);
    pgSync.persistPayment(paymentTx);
    this.save();

    return {
      alreadyProcessed: false,
      payment: paymentTx,
      quote,
      status: this.getUserSubscriptionStatus(params.userId),
    };
  }

  /**
   * Reserves points prior to creating an external checkout session to prevent concurrent double-spend.
   */
  public createPointReservation(params: {
    userId: string;
    plan: PremiumPlanKey;
    pointsToRedeem: number;
    originalPriceJpy: number;
    discountAmountJpy: number;
    discountedPriceJpy: number;
    remainingAmountJpy: number;
    paymentMethod: SupportedPaymentMethod;
  }): PointReservation | null {
    this.cleanupExpiredReservations();
    if (params.pointsToRedeem <= 0) {
      return null;
    }

    const user = this.getUserById(params.userId);
    if (!user) throw new Error('USER_NOT_FOUND');

    const available = this.getAvailablePoints(params.userId);
    if (available < params.pointsToRedeem) {
      throw new Error(
        `Insufficient available points to reserve. Requested ${params.pointsToRedeem}, available ${available}.`
      );
    }

    const now = new Date();
    const ttlMinutes =
      params.paymentMethod === 'konbini' || params.paymentMethod === 'auto'
        ? KONBINI_EXPIRES_AFTER_DAYS * 24 * 60 + 60 // Cover Konbini 3-day payment window + 1h buffer
        : RESERVATION_TTL_MINUTES;
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

    const reservationId = `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    user.reservedPoints = Math.max(0, Math.floor(user.reservedPoints || 0)) + params.pointsToRedeem;

    const reservation: PointReservation = {
      id: reservationId,
      userId: user.id,
      plan: params.plan,
      pointsReserved: params.pointsToRedeem,
      originalPriceJpy: params.originalPriceJpy,
      discountAmountJpy: params.discountAmountJpy,
      discountedPriceJpy: params.discountedPriceJpy,
      remainingAmountJpy: params.remainingAmountJpy,
      paymentMethod: params.paymentMethod,
      status: 'reserved',
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    this.data.pointReservations = this.data.pointReservations || [];
    this.data.pointReservations.unshift(reservation);

    this.data.pointTransactions = this.data.pointTransactions || [];
    const reserveTx: PointTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      type: 'reserve',
      amount: -params.pointsToRedeem,
      yenValue: params.pointsToRedeem * POINTS_TO_YEN_RATE,
      balanceAfter: Math.max(0, Math.floor(user.rewardPoints || 0)),
      reservedAfter: user.reservedPoints,
      referenceId: reservationId,
      description: `Reserved ${params.pointsToRedeem.toLocaleString()} points (¥${params.pointsToRedeem.toLocaleString()}) for pending ${params.plan} checkout`,
      createdAt: now.toISOString(),
    };
    this.data.pointTransactions.unshift(reserveTx);

    pgSync.persistUser(user);
    pgSync.persistPointReservation(reservation);
    pgSync.persistPointTransaction(reserveTx);
    this.save();
    return reservation;
  }

  public attachSessionToReservation(reservationId: string, checkoutSessionId: string): void {
    const res = this.getPointReservationById(reservationId);
    if (res) {
      res.checkoutSessionId = checkoutSessionId;
      pgSync.persistPointReservation(res);
      this.save();
    }
  }

  /**
   * Idempotently confirms a verified successful external payment:
   * - Finalizes point deduction from reserved + reward balance (only once)
   * - Logs PaymentTransaction & PointTransaction
   * - Activates Premium membership
   */
  public confirmExternalCheckoutPayment(params: {
    userId: string;
    plan: PremiumPlanKey;
    checkoutSessionId: string;
    reservationId?: string;
    amountPaidJpy: number;
    currency: string;
    paymentMethod?: string;
    paymentIntentId?: string;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
    receiptUrl?: string;
  }) {
    // Idempotency: prevent double activation or double point deduction for the same checkout session
    const existingPayment = (this.data.payments || []).find(
      (p) => p.checkoutSessionId === params.checkoutSessionId && p.status === 'succeeded'
    );
    if (existingPayment) {
      return {
        alreadyProcessed: true,
        payment: existingPayment,
      };
    }

    const user = this.getUserById(params.userId);
    if (!user) {
      return { alreadyProcessed: false, error: 'USER_NOT_FOUND' };
    }

    const now = new Date();
    const planPricing = PRICING_PLANS[params.plan];
    let pointsRedeemed = 0;

    const reservation =
      (params.reservationId ? this.getPointReservationById(params.reservationId) : undefined) ||
      this.getPointReservationBySessionId(params.checkoutSessionId);

    if (reservation) {
      if (reservation.status === 'reserved') {
        pointsRedeemed = reservation.pointsReserved;
        user.reservedPoints = Math.max(0, (user.reservedPoints || 0) - pointsRedeemed);
        user.rewardPoints = Math.max(0, (user.rewardPoints || 0) - pointsRedeemed);
        reservation.status = 'confirmed';
        reservation.resolvedAt = now.toISOString();

        this.data.pointTransactions = this.data.pointTransactions || [];
        const confirmTx: PointTransaction = {
          id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'redeem',
          amount: -pointsRedeemed,
          yenValue: pointsRedeemed * POINTS_TO_YEN_RATE,
          balanceAfter: user.rewardPoints,
          reservedAfter: user.reservedPoints,
          referenceId: reservation.id,
          description: `Deducted ${pointsRedeemed.toLocaleString()} points (¥${pointsRedeemed.toLocaleString()}) after verified ${params.plan} payment`,
          createdAt: now.toISOString(),
        };
        this.data.pointTransactions.unshift(confirmTx);
        pgSync.persistPointReservation(reservation);
        pgSync.persistPointTransaction(confirmTx);
      } else if (reservation.status === 'confirmed') {
        pointsRedeemed = reservation.pointsReserved;
      } else if (reservation.status === 'released') {
        // Rare edge case: reservation had timed out before delayed payment arrived; deduct from available if still present
        const deductable = Math.min(reservation.pointsReserved, this.getAvailablePoints(user.id));
        if (deductable > 0) {
          pointsRedeemed = deductable;
          user.rewardPoints = Math.max(0, (user.rewardPoints || 0) - deductable);
          reservation.status = 'confirmed';
          reservation.resolvedAt = now.toISOString();
          const delayedTx: PointTransaction = {
            id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userId: user.id,
            type: 'redeem',
            amount: -deductable,
            yenValue: deductable * POINTS_TO_YEN_RATE,
            balanceAfter: user.rewardPoints,
            reservedAfter: Math.max(0, user.reservedPoints || 0),
            referenceId: reservation.id,
            description: `Deducted ${deductable.toLocaleString()} points upon delayed payment confirmation`,
            createdAt: now.toISOString(),
          };
          this.data.pointTransactions.unshift(delayedTx);
          pgSync.persistPointReservation(reservation);
          pgSync.persistPointTransaction(delayedTx);
        }
      }
    }

    const paymentTx: PaymentTransaction = {
      id: `pay-${Date.now()}-${params.checkoutSessionId.slice(-6)}`,
      userId: user.id,
      userEmail: user.email,
      username: user.username,
      amount: params.amountPaidJpy,
      currency: (params.currency || 'jpy').toLowerCase(),
      plan: params.plan,
      provider: 'stripe',
      paymentMethod: params.paymentMethod || reservation?.paymentMethod || 'card',
      status: 'succeeded',
      createdAt: now.toISOString(),
      originalPriceJpy: reservation?.originalPriceJpy ?? planPricing.originalPriceJpy,
      discountAmountJpy: reservation?.discountAmountJpy ?? planPricing.discountAmountJpy,
      pointsRedeemed,
      pointsDiscountJpy: pointsRedeemed * POINTS_TO_YEN_RATE,
      checkoutSessionId: params.checkoutSessionId,
      reservationId: reservation?.id,
      stripePaymentIntentId: params.paymentIntentId,
      receiptUrl: params.receiptUrl,
    };

    this.data.payments = this.data.payments || [];
    const pendingIdx = this.data.payments.findIndex(
      (p) => p.checkoutSessionId === params.checkoutSessionId && p.status === 'pending'
    );
    let persistedPayment: PaymentTransaction;
    if (pendingIdx !== -1) {
      this.data.payments[pendingIdx] = {
        ...this.data.payments[pendingIdx],
        ...paymentTx,
        id: this.data.payments[pendingIdx].id,
      };
      persistedPayment = this.data.payments[pendingIdx];
    } else {
      this.data.payments.unshift(paymentTx);
      persistedPayment = paymentTx;
    }

    const expiresAt = this.computeNextExpirationDate(user, params.plan, now);
    user.subscription = {
      ...(user.subscription || { startedAt: now.toISOString() }),
      tier: 'premium',
      plan: params.plan,
      status: 'active',
      isActive: true,
      startedAt: user.subscription?.startedAt || now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      updatedAt: now.toISOString(),
      stripeCustomerId: params.stripeCustomerId || user.subscription?.stripeCustomerId,
      stripeSubscriptionId: params.stripeSubscriptionId || user.subscription?.stripeSubscriptionId,
    };

    pgSync.persistUser(user);
    pgSync.persistPayment(persistedPayment);
    this.save();

    return {
      alreadyProcessed: false,
      payment: paymentTx,
      pointsRedeemed,
    };
  }

  /**
   * Restores reserved points when external payment fails, expires, or is canceled.
   * Never deducts user's rewardPoints balance; idempotent against repeated webhooks.
   */
  public releasePointReservation(params: {
    reservationId?: string;
    checkoutSessionId?: string;
    reason: 'failed' | 'expired' | 'canceled' | 'stripe_error';
    recordFailedPayment?: {
      userId: string;
      plan: PremiumPlanKey;
      amountJpy: number;
      currency: string;
      paymentMethod?: string;
    };
  }) {
    const reservation =
      (params.reservationId ? this.getPointReservationById(params.reservationId) : undefined) ||
      (params.checkoutSessionId ? this.getPointReservationBySessionId(params.checkoutSessionId) : undefined);

    const now = new Date();
    let released = false;
    let restoredPoints = 0;

    if (reservation && reservation.status === 'reserved') {
      const user = this.getUserById(reservation.userId);
      if (user) {
        restoredPoints = reservation.pointsReserved;
        user.reservedPoints = Math.max(0, (user.reservedPoints || 0) - restoredPoints);

        this.data.pointTransactions = this.data.pointTransactions || [];
        const relTx: PointTransaction = {
          id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'release',
          amount: restoredPoints,
          yenValue: restoredPoints * POINTS_TO_YEN_RATE,
          balanceAfter: Math.max(0, Math.floor(user.rewardPoints || 0)),
          reservedAfter: user.reservedPoints,
          referenceId: reservation.id,
          description: `Restored ${restoredPoints.toLocaleString()} points after checkout ${params.reason}`,
          createdAt: now.toISOString(),
        };
        this.data.pointTransactions.unshift(relTx);
        pgSync.persistUser(user);
        pgSync.persistPointTransaction(relTx);
      }

      reservation.status = 'released';
      reservation.releaseReason = params.reason;
      reservation.resolvedAt = now.toISOString();
      pgSync.persistPointReservation(reservation);
      released = true;
    }

    if (
      params.recordFailedPayment &&
      params.checkoutSessionId &&
      !(this.data.payments || []).some(
        (p) =>
          p.checkoutSessionId === params.checkoutSessionId &&
          (p.status === 'failed' || p.status === 'expired' || p.status === 'succeeded')
      )
    ) {
      this.data.payments = this.data.payments || [];
      const pendingIdx = this.data.payments.findIndex(
        (p) => p.checkoutSessionId === params.checkoutSessionId && p.status === 'pending'
      );
      const nextStatus = params.reason === 'expired' ? 'expired' : 'failed';
      if (pendingIdx !== -1) {
        this.data.payments[pendingIdx] = {
          ...this.data.payments[pendingIdx],
          status: nextStatus,
          pointsRedeemed: 0,
          pointsDiscountJpy: 0,
        };
        pgSync.persistPayment(this.data.payments[pendingIdx]);
      } else {
        const u = this.getUserById(params.recordFailedPayment.userId);
        if (u) {
          const planPricing = PRICING_PLANS[params.recordFailedPayment.plan];
          const failPayment: PaymentTransaction = {
            id: `pay-fail-${Date.now()}-${params.checkoutSessionId.slice(-6)}`,
            userId: u.id,
            userEmail: u.email,
            username: u.username,
            amount: params.recordFailedPayment.amountJpy,
            currency: (params.recordFailedPayment.currency || 'jpy').toLowerCase(),
            plan: params.recordFailedPayment.plan,
            provider: 'stripe',
            paymentMethod: params.recordFailedPayment.paymentMethod || reservation?.paymentMethod || 'card',
            status: nextStatus,
            createdAt: now.toISOString(),
            originalPriceJpy: reservation?.originalPriceJpy ?? planPricing.originalPriceJpy,
            discountAmountJpy: reservation?.discountAmountJpy ?? planPricing.discountAmountJpy,
            pointsRedeemed: 0,
            pointsDiscountJpy: 0,
            checkoutSessionId: params.checkoutSessionId,
            reservationId: reservation?.id,
          };
          this.data.payments.unshift(failPayment);
          pgSync.persistPayment(failPayment);
        }
      }
    }

    this.save();
    return { released, restoredPoints, reservation };
  }

  private computeNextExpirationDate(user: User, plan: PremiumPlanKey, now: Date): Date {
    // If user already has an active non-expired future end date, extend from that date; otherwise from now.
    let baseDate = now;
    if (user.subscription?.tier === 'premium' && user.subscription?.expiresAt) {
      const existingExp = new Date(user.subscription.expiresAt);
      if (!isNaN(existingExp.getTime()) && existingExp.getTime() > now.getTime()) {
        baseDate = existingExp;
      }
    }
    const expiresAt = new Date(baseDate.getTime());
    if (plan === 'yearly') {
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    } else {
      expiresAt.setMonth(expiresAt.getMonth() + 1);
    }
    return expiresAt;
  }

  // ==========================================
  // SOCIAL INTERACTIONS, MEDIA, CMS & ADMIN OPS
  // ==========================================

  public getPostById(postId: string): PostItem | undefined {
    return this.data.posts.find((p) => p.id === postId);
  }

  public getPostLikes(postId: string): PostLike[] {
    return (this.data.likes || []).filter((l) => l.postId === postId);
  }

  public getPostComments(postId: string, includeHidden = false): PostComment[] {
    return (this.data.comments || [])
      .filter((c) => c.postId === postId && (includeHidden || c.status === 'visible'))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .map((c) => {
        const author = this.getUserById(c.userId);
        return {
          ...c,
          userName: author?.name || c.userName || c.username,
          userAvatar: author?.avatar || c.userAvatar,
        };
      });
  }

  public getPostCommentsPaginated(
    postId: string,
    options?: { includeHidden?: boolean; limit?: number; offset?: number }
  ) {
    const includeHidden = options?.includeHidden ?? false;
    const allComments = this.getPostComments(postId, includeHidden);
    const totalCount = allComments.length;

    const rootComments = allComments.filter((c) => !c.parentId);
    const totalRootCount = rootComments.length;

    const limit = typeof options?.limit === 'number' && options.limit > 0 ? Math.min(options.limit, 100) : 0;
    const offset = typeof options?.offset === 'number' && options.offset >= 0 ? options.offset : 0;

    if (limit <= 0) {
      return {
        comments: allComments,
        totalCount,
        totalRootCount,
        hasMore: false,
      };
    }

    const slicedRoots = rootComments.slice(offset, offset + limit);
    const includedIds = new Set(slicedRoots.map((c) => c.id));
    const replies = allComments.filter((c) => c.parentId && includedIds.has(c.parentId));
    const combined = [...slicedRoots, ...replies].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    return {
      comments: combined,
      totalCount,
      totalRootCount,
      hasMore: offset + slicedRoots.length < totalRootCount,
    };
  }

  public enrichPost(post: PostItem, viewerUserId?: string) {
    const postLikes = this.getPostLikes(post.id);
    const postComments = this.getPostComments(post.id, false);
    const authorUser = this.getUserById(post.author.id);
    const isFollowedByMe = viewerUserId
      ? (this.data.follows || []).some((f) => f.followerId === viewerUserId && f.followingId === post.author.id)
      : false;

    const baseLikes = Math.max(0, post.likes || 0);
    const effectiveLikesCount = postLikes.length + baseLikes;
    const likedByMe = viewerUserId ? postLikes.some((l) => l.userId === viewerUserId) : false;

    const rawMedia: MediaAttachment[] =
      Array.isArray(post.media) && post.media.length > 0
        ? post.media
        : post.videoUrl
        ? [{ id: `m-${post.id}`, url: post.videoUrl, mediaType: 'video' }]
        : post.image
        ? [{ id: `m-${post.id}`, url: post.image, mediaType: 'image' }]
        : [];

    const media: MediaAttachment[] = [...rawMedia]
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((m, idx) => ({
        ...m,
        id: m.id || `pm-${post.id}-${idx}`,
        postId: m.postId || post.id,
        mediaType: m.mediaType === 'video' ? 'video' : 'image',
        caption: typeof m.caption === 'string' ? m.caption : '',
        displayOrder: typeof m.displayOrder === 'number' ? m.displayOrder : idx,
        createdAt: m.createdAt || post.createdAt,
      }));

    return {
      ...post,
      author: {
        ...post.author,
        name: authorUser?.name || post.author.name || post.author.username,
        avatar: authorUser?.avatar || post.author.avatar,
      },
      media,
      hashtags: Array.isArray(post.hashtags) ? post.hashtags : [],
      likes: effectiveLikesCount,
      likesCount: effectiveLikesCount,
      likedByMe,
      likedUsersPreview: postLikes.slice(0, 6).map((l) => ({
        userId: l.userId,
        username: l.username,
        avatar: l.avatar,
      })),
      commentsCount: postComments.length,
      isFollowedByMe,
      sharesCount: post.sharesCount || 0,
    };
  }

  public togglePostLike(postId: string, user: User) {
    const post = this.getPostById(postId);
    if (!post) return null;

    this.data.likes = this.data.likes || [];
    const alreadyLiked = this.data.likes.some(
      (l) => l.postId === postId && l.userId === user.id
    );

    let liked: boolean;
    let likeId: string | null = null;
    if (alreadyLiked) {
      // Remove all matching (userId, postId) rows to guarantee clean unique unlike
      this.data.likes = this.data.likes.filter(
        (l) => !(l.postId === postId && l.userId === user.id)
      );
      pgSync.persistLikeDelete(postId, user.id);
      liked = false;
    } else {
      // Enforce unique (userId, postId) constraint before inserting
      const duplicateCheck = this.data.likes.some(
        (l) => l.postId === postId && l.userId === user.id
      );
      if (!duplicateCheck) {
        likeId = `like-${crypto.randomUUID()}`;
        const newLike: PostLike = {
          id: likeId,
          postId,
          userId: user.id,
          username: user.username,
          avatar: user.avatar,
          createdAt: new Date().toISOString(),
        };
        this.data.likes.unshift(newLike);
        pgSync.persistLikeInsert(newLike);
      }
      liked = true;
    }

    this.save();
    const enriched = this.enrichPost(post, user.id);
    return {
      liked,
      likeId,
      postId,
      userId: user.id,
      likesCount: enriched.likesCount,
      likedUsersPreview: enriched.likedUsersPreview,
      post: enriched,
    };
  }

  public incrementPostShare(postId: string) {
    const post = this.getPostById(postId);
    if (!post) return null;
    post.sharesCount = (post.sharesCount || 0) + 1;
    pgSync.persistPost(post);
    this.save();
    return post.sharesCount;
  }

  public addComment(params: {
    postId: string;
    user: User;
    text: string;
    parentId?: string | null;
  }): PostComment | null {
    const post = this.getPostById(params.postId);
    if (!post) return null;

    this.data.comments = this.data.comments || [];

    // Prevent rapid duplicate comment submission within 3 seconds
    const cleanText = params.text.trim();
    const recentDup = this.data.comments.find(
      (c) =>
        c.postId === params.postId &&
        c.userId === params.user.id &&
        c.text === cleanText &&
        (c.parentId || null) === (params.parentId || null) &&
        Date.now() - new Date(c.createdAt).getTime() < 3000
    );
    if (recentDup) {
      return recentDup;
    }

    const comment: PostComment = {
      id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      postId: params.postId,
      userId: params.user.id,
      username: params.user.username,
      userAvatar: params.user.avatar,
      parentId: params.parentId || null,
      text: cleanText,
      status: 'visible',
      createdAt: new Date().toISOString(),
    };

    this.data.comments.push(comment);
    pgSync.persistComment(comment);
    this.save();
    return {
      ...comment,
      userName: params.user.name || params.user.username,
    };
  }

  public getCommentById(commentId: string): PostComment | undefined {
    return (this.data.comments || []).find((c) => c.id === commentId);
  }

  public getAllComments(): PostComment[] {
    return [...(this.data.comments || [])].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public updateComment(commentId: string, updates: Partial<PostComment>): PostComment | null {
    this.data.comments = this.data.comments || [];
    const idx = this.data.comments.findIndex((c) => c.id === commentId);
    if (idx === -1) return null;
    this.data.comments[idx] = {
      ...this.data.comments[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    pgSync.persistComment(this.data.comments[idx]);
    this.save();
    return this.data.comments[idx];
  }

  public deleteComment(commentId: string): boolean {
    this.data.comments = this.data.comments || [];
    const before = this.data.comments.length;
    this.data.comments = this.data.comments.filter(
      (c) => c.id !== commentId && c.parentId !== commentId
    );
    if (this.data.comments.length !== before) {
      pgSync.removeComment(commentId);
      this.save();
      return true;
    }
    return false;
  }

  public toggleFollow(followerId: string, followingId: string) {
    if (followerId === followingId) return null;
    const target = this.getUserById(followingId);
    if (!target) return null;

    this.data.follows = this.data.follows || [];
    const idx = this.data.follows.findIndex(
      (f) => f.followerId === followerId && f.followingId === followingId
    );
    let following: boolean;
    if (idx !== -1) {
      // Remove all matching duplicates if any existed
      this.data.follows = this.data.follows.filter(
        (f) => !(f.followerId === followerId && f.followingId === followingId)
      );
      pgSync.persistFollowDelete(followerId, followingId);
      following = false;
    } else {
      const follow: UserFollow = {
        id: `fol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        followerId,
        followingId,
        createdAt: new Date().toISOString(),
      };
      this.data.follows.unshift(follow);
      pgSync.persistFollowInsert(follow);
      following = true;
    }
    this.save();
    const targetStats = this.getFollowStats(followingId, followerId);
    const actorStats = this.getFollowStats(followerId, followerId);
    return {
      following,
      ...targetStats,
      followerFollowingCount: actorStats.followingCount,
      followerFollowersCount: actorStats.followersCount,
    };
  }

  public setFollowState(followerId: string, followingId: string, shouldFollow: boolean) {
    if (followerId === followingId) return null;
    const target = this.getUserById(followingId);
    if (!target) return null;

    this.data.follows = this.data.follows || [];
    const exists = this.data.follows.some(
      (f) => f.followerId === followerId && f.followingId === followingId
    );

    if (shouldFollow && !exists) {
      const follow: UserFollow = {
        id: `fol-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        followerId,
        followingId,
        createdAt: new Date().toISOString(),
      };
      this.data.follows.unshift(follow);
      pgSync.persistFollowInsert(follow);
      this.save();
    } else if (!shouldFollow && exists) {
      this.data.follows = this.data.follows.filter(
        (f) => !(f.followerId === followerId && f.followingId === followingId)
      );
      pgSync.persistFollowDelete(followerId, followingId);
      this.save();
    }

    const targetStats = this.getFollowStats(followingId, followerId);
    const actorStats = this.getFollowStats(followerId, followerId);
    return {
      following: shouldFollow,
      changed: exists !== shouldFollow,
      ...targetStats,
      followerFollowingCount: actorStats.followingCount,
      followerFollowersCount: actorStats.followersCount,
    };
  }

  public getFollowEdges(userId: string, kind: 'followers' | 'following'): Array<{ peerId: string; createdAt: string }> {
    const follows = this.data.follows || [];
    const seen = new Set<string>();
    const edges: Array<{ peerId: string; createdAt: string }> = [];

    const sorted = [...follows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    for (const f of sorted) {
      if (kind === 'followers' && f.followingId === userId) {
        if (!seen.has(f.followerId) && f.followerId !== userId) {
          seen.add(f.followerId);
          edges.push({ peerId: f.followerId, createdAt: f.createdAt });
        }
      } else if (kind === 'following' && f.followerId === userId) {
        if (!seen.has(f.followingId) && f.followingId !== userId) {
          seen.add(f.followingId);
          edges.push({ peerId: f.followingId, createdAt: f.createdAt });
        }
      }
    }
    return edges;
  }

  public getFollowStats(userId: string, viewerId?: string) {
    const follows = this.data.follows || [];
    const followerSet = new Set<string>();
    const followingSet = new Set<string>();
    let isFollowing = false;

    for (const f of follows) {
      if (f.followingId === userId && f.followerId !== userId) {
        const peer = this.getUserById(f.followerId);
        if (peer && !isUserDeleted(peer) && isUserApprovedStatus(peer.status)) {
          followerSet.add(f.followerId);
        }
      }
      if (f.followerId === userId && f.followingId !== userId) {
        const peer = this.getUserById(f.followingId);
        if (peer && !isUserDeleted(peer) && isUserApprovedStatus(peer.status)) {
          followingSet.add(f.followingId);
        }
      }
      if (viewerId && f.followerId === viewerId && f.followingId === userId) {
        isFollowing = true;
      }
    }

    return {
      followersCount: followerSet.size,
      followingCount: followingSet.size,
      isFollowing,
      isFollowedByMe: isFollowing,
    };
  }

  public addNotification(entry: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>): NotificationItem {
    this.data.notifications = this.data.notifications || [];
    const item: NotificationItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...entry,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(item);
    if (this.data.notifications.length > 2000) {
      this.data.notifications = this.data.notifications.slice(0, 2000);
    }
    pgSync.persistNotification(item);
    this.save();
    return item;
  }

  public notifyAdmins(entry: Omit<NotificationItem, 'id' | 'userId' | 'read' | 'createdAt'>): NotificationItem[] {
    const admins = this.data.users.filter(
      (u) => (u.role === 'admin' || u.role === 'super_admin') && isUserApprovedStatus(u.status)
    );
    return admins.map((admin) =>
      this.addNotification({
        ...entry,
        userId: admin.id,
      })
    );
  }

  public getNotifications(userId: string): NotificationItem[] {
    return (this.data.notifications || [])
      .filter((n) => n.userId === userId)
      .slice(0, 60);
  }

  public markNotificationsRead(userId: string, notificationId?: string): number {
    this.data.notifications = this.data.notifications || [];
    let count = 0;
    for (const n of this.data.notifications) {
      if (n.userId === userId && !n.read && (!notificationId || n.id === notificationId)) {
        n.read = true;
        count++;
      }
    }
    if (count > 0) {
      pgSync.persistNotificationsRead(userId, notificationId);
      this.save();
    }
    return count;
  }

  public addReport(entry: Omit<ContentReport, 'id' | 'status' | 'createdAt'>): ContentReport {
    this.data.reports = this.data.reports || [];
    const report: ContentReport = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...entry,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.data.reports.unshift(report);
    if (entry.targetType === 'post') {
      const p = this.getPostById(entry.targetId);
      if (p && p.status === 'published') {
        p.status = 'flagged';
        pgSync.persistPost(p);
      }
    }
    pgSync.persistReport(report);
    this.save();
    return report;
  }

  public getReports(status?: string): ContentReport[] {
    const list = this.data.reports || [];
    if (status && status !== 'all') {
      return list.filter((r) => r.status === status);
    }
    return list;
  }

  public resolveReport(
    reportId: string,
    params: { status: 'resolved' | 'dismissed'; resolvedBy: string; resolutionNote?: string }
  ): ContentReport | null {
    this.data.reports = this.data.reports || [];
    const idx = this.data.reports.findIndex((r) => r.id === reportId);
    if (idx === -1) return null;
    this.data.reports[idx] = {
      ...this.data.reports[idx],
      status: params.status,
      resolvedBy: params.resolvedBy,
      resolutionNote: params.resolutionNote,
      resolvedAt: new Date().toISOString(),
    };
    pgSync.persistReport(this.data.reports[idx]);
    this.save();
    return this.data.reports[idx];
  }

  public addMediaRecord(record: MediaFileRecord): void {
    this.data.mediaFiles = this.data.mediaFiles || [];
    const { binaryData, ...metaOnly } = record;
    this.data.mediaFiles.unshift(metaOnly);
    pgSync.persistMediaFile(metaOnly, binaryData);
    this.save();
  }

  public getMediaRecords(): MediaFileRecord[] {
    return this.data.mediaFiles || [];
  }

  // CMS: Categories, Events, Q&A, Announcements
  public getCategories(): CategoryItem[] {
    return [...(this.data.categories || [])].sort((a, b) => a.order - b.order);
  }

  public upsertCategory(item: Partial<CategoryItem> & { id?: string }): CategoryItem {
    this.data.categories = this.data.categories || [];
    const idx = item.id ? this.data.categories.findIndex((c) => c.id === item.id) : -1;
    if (idx !== -1) {
      this.data.categories[idx] = { ...this.data.categories[idx], ...item };
      pgSync.persistCategory(this.data.categories[idx]);
      this.save();
      return this.data.categories[idx];
    }
    const created: CategoryItem = {
      id: item.id || `cat-${Date.now()}`,
      name: item.name || 'New Category',
      jpName: item.jpName || '',
      icon: item.icon || '🍽️',
      isActive: item.isActive ?? true,
      order: item.order ?? this.data.categories.length + 1,
    };
    this.data.categories.push(created);
    pgSync.persistCategory(created);
    this.save();
    return created;
  }

  public deleteCategory(id: string): boolean {
    const before = (this.data.categories || []).length;
    this.data.categories = (this.data.categories || []).filter((c) => c.id !== id);
    if (this.data.categories.length !== before) {
      pgSync.removeCategory(id);
      this.save();
      return true;
    }
    return false;
  }

  public getEvents(): EventItem[] {
    return this.data.events || [];
  }

  public upsertEvent(item: Partial<EventItem> & { id?: string }): EventItem {
    this.data.events = this.data.events || [];
    const idx = item.id ? this.data.events.findIndex((e) => e.id === item.id) : -1;
    if (idx !== -1) {
      this.data.events[idx] = { ...this.data.events[idx], ...item };
      pgSync.persistEvent(this.data.events[idx]);
      this.save();
      return this.data.events[idx];
    }
    const created: EventItem = {
      id: item.id || `evt-${Date.now()}`,
      title: item.title || 'Culinary Event',
      description: item.description || '',
      location: item.location || 'Tokyo, Japan',
      date: item.date || new Date(Date.now() + 7 * 86400000).toISOString(),
      category: item.category || 'Tasting',
      image: item.image,
      capacity: item.capacity || 50,
      isFeatured: item.isFeatured ?? false,
      isActive: item.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    this.data.events.unshift(created);
    pgSync.persistEvent(created);
    this.save();
    return created;
  }

  public deleteEvent(id: string): boolean {
    const before = (this.data.events || []).length;
    this.data.events = (this.data.events || []).filter((e) => e.id !== id);
    this.data.eventRegistrations = (this.data.eventRegistrations || []).filter((r) => r.eventId !== id);
    if (this.data.events.length !== before) {
      pgSync.removeEvent(id);
      this.save();
      return true;
    }
    return false;
  }

  public registerForEvent(eventId: string, user: User): { registered: boolean; count: number; alreadyRegistered?: boolean } {
    const evt = (this.data.events || []).find((e) => e.id === eventId && e.isActive);
    if (!evt) throw new Error('Event not found.');
    this.data.eventRegistrations = this.data.eventRegistrations || [];
    const existing = this.data.eventRegistrations.find((r) => r.eventId === eventId && r.userId === user.id);
    if (existing) {
      const count = this.data.eventRegistrations.filter((r) => r.eventId === eventId).length;
      return { registered: true, alreadyRegistered: true, count };
    }
    const reg: EventRegistration = {
      id: `ereg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventId,
      userId: user.id,
      username: user.username,
      email: user.email,
      createdAt: new Date().toISOString(),
    };
    this.data.eventRegistrations.unshift(reg);
    pgSync.persistEventRegistration(reg);
    this.save();
    return {
      registered: true,
      count: this.data.eventRegistrations.filter((r) => r.eventId === eventId).length,
    };
  }

  public getEventRegistrations(eventId?: string): EventRegistration[] {
    const list = this.data.eventRegistrations || [];
    return eventId ? list.filter((r) => r.eventId === eventId) : list;
  }

  public getQaItems(): QaItem[] {
    return [...(this.data.qaItems || [])].sort((a, b) => a.order - b.order);
  }

  public upsertQaItem(item: Partial<QaItem> & { id?: string }): QaItem {
    this.data.qaItems = this.data.qaItems || [];
    const idx = item.id ? this.data.qaItems.findIndex((q) => q.id === item.id) : -1;
    if (idx !== -1) {
      this.data.qaItems[idx] = { ...this.data.qaItems[idx], ...item };
      pgSync.persistQaItem(this.data.qaItems[idx]);
      this.save();
      return this.data.qaItems[idx];
    }
    const created: QaItem = {
      id: item.id || `qa-${Date.now()}`,
      question: item.question || 'New Question',
      answer: item.answer || '',
      category: item.category || 'General',
      isActive: item.isActive ?? true,
      order: item.order ?? this.data.qaItems.length + 1,
      createdAt: new Date().toISOString(),
    };
    this.data.qaItems.push(created);
    pgSync.persistQaItem(created);
    this.save();
    return created;
  }

  public deleteQaItem(id: string): boolean {
    const before = (this.data.qaItems || []).length;
    this.data.qaItems = (this.data.qaItems || []).filter((q) => q.id !== id);
    if (this.data.qaItems.length !== before) {
      pgSync.removeQaItem(id);
      this.save();
      return true;
    }
    return false;
  }

  public getAnnouncements(): AnnouncementItem[] {
    return this.data.announcements || [];
  }

  public upsertAnnouncement(item: Partial<AnnouncementItem> & { id?: string }): AnnouncementItem {
    this.data.announcements = this.data.announcements || [];
    const idx = item.id ? this.data.announcements.findIndex((a) => a.id === item.id) : -1;
    if (idx !== -1) {
      this.data.announcements[idx] = { ...this.data.announcements[idx], ...item };
      pgSync.persistAnnouncement(this.data.announcements[idx]);
      this.save();
      return this.data.announcements[idx];
    }
    const created: AnnouncementItem = {
      id: item.id || `ann-${Date.now()}`,
      title: item.title || 'Announcement',
      message: item.message || '',
      type: item.type || 'info',
      linkUrl: item.linkUrl,
      isActive: item.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    this.data.announcements.unshift(created);
    pgSync.persistAnnouncement(created);
    this.save();
    return created;
  }

  public deleteAnnouncement(id: string): boolean {
    const before = (this.data.announcements || []).length;
    this.data.announcements = (this.data.announcements || []).filter((a) => a.id !== id);
    if (this.data.announcements.length !== before) {
      pgSync.removeAnnouncement(id);
      this.save();
      return true;
    }
    return false;
  }

  // Admin: Manual Point Adjustment & Payment Refund & Suspicious Points
  public adjustUserPoints(userId: string, delta: number, reason: string, admin: User) {
    const user = this.getUserById(userId);
    if (!user) throw new Error('User not found.');
    const intDelta = Math.trunc(delta);
    if (intDelta === 0) throw new Error('Point adjustment must be non-zero.');

    const current = Math.max(0, Math.floor(user.rewardPoints || 0));
    const nextBalance = Math.max(0, current + intDelta);
    const actualDelta = nextBalance - current;
    user.rewardPoints = nextBalance;

    this.data.pointTransactions = this.data.pointTransactions || [];
    const tx: PointTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.id,
      type: 'admin_adjust',
      amount: actualDelta,
      yenValue: Math.abs(actualDelta) * POINTS_TO_YEN_RATE,
      balanceAfter: nextBalance,
      reservedAfter: Math.max(0, user.reservedPoints || 0),
      referenceId: `adj-${admin.id}-${Date.now()}`,
      description: `Admin adjustment (${actualDelta >= 0 ? '+' : ''}${actualDelta} pts): ${reason}`,
      createdAt: new Date().toISOString(),
    };
    this.data.pointTransactions.unshift(tx);

    this.addAuditLog({
      adminId: admin.id,
      adminUsername: admin.username,
      action: 'POINTS_MANUALLY_ADJUSTED',
      targetType: 'points',
      targetId: user.id,
      details: `Adjusted @${user.username} points by ${actualDelta >= 0 ? '+' : ''}${actualDelta} (new balance: ${nextBalance} pts). Reason: ${reason}`,
    });

    pgSync.persistUser(user);
    pgSync.persistPointTransaction(tx);
    this.save();
    return { user, transaction: tx };
  }

  public refundPayment(paymentId: string, reason: string, admin: User) {
    this.data.payments = this.data.payments || [];
    const payment = this.data.payments.find((p) => p.id === paymentId);
    if (!payment) throw new Error('Payment record not found.');
    if (payment.status === 'refunded') throw new Error('Payment is already refunded.');
    if (payment.status !== 'succeeded') throw new Error('Only succeeded payments can be refunded.');

    payment.status = 'refunded';
    payment.refundedAt = new Date().toISOString();
    payment.refundReason = reason || 'Administrative refund';
    payment.refundedBy = admin.username;

    const user = this.getUserById(payment.userId);
    if (user) {
      // Restore points redeemed in this purchase if applicable
      if ((payment.pointsRedeemed || 0) > 0) {
        const restorePts = payment.pointsRedeemed!;
        user.rewardPoints = Math.max(0, Math.floor(user.rewardPoints || 0)) + restorePts;
        this.data.pointTransactions = this.data.pointTransactions || [];
        const refundTx: PointTransaction = {
          id: `ptx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId: user.id,
          type: 'refund',
          amount: restorePts,
          yenValue: restorePts * POINTS_TO_YEN_RATE,
          balanceAfter: user.rewardPoints,
          reservedAfter: Math.max(0, user.reservedPoints || 0),
          referenceId: payment.id,
          description: `Refunded ${restorePts.toLocaleString()} pts from ${payment.plan} payment refund (${payment.id})`,
          createdAt: new Date().toISOString(),
        };
        this.data.pointTransactions.unshift(refundTx);
        pgSync.persistPointTransaction(refundTx);
      }
      if (user.subscription?.tier === 'premium') {
        user.subscription.status = 'canceled';
        user.subscription.tier = 'free';
        user.subscription.isActive = false;
        user.subscription.canceledAt = new Date().toISOString();
      }
      pgSync.persistUser(user);
    }

    this.addAuditLog({
      adminId: admin.id,
      adminUsername: admin.username,
      action: 'PAYMENT_REFUNDED',
      targetType: 'payment',
      targetId: payment.id,
      details: `Refunded ¥${payment.amount.toLocaleString()} (${payment.pointsRedeemed || 0} pts) for @${payment.username}. Reason: ${payment.refundReason}`,
    });

    pgSync.persistPayment(payment);
    this.save();
    return payment;
  }

  public getSuspiciousPointActivity() {
    const txs = this.data.pointTransactions || [];
    const alerts: Array<{ userId: string; username: string; reason: string; severity: 'high' | 'medium'; recentPoints: number }> = [];

    const byUser = new Map<string, PointTransaction[]>();
    for (const tx of txs) {
      const arr = byUser.get(tx.userId) || [];
      arr.push(tx);
      byUser.set(tx.userId, arr);
    }

    const oneDayAgo = Date.now() - 86400000;
    for (const [uid, list] of byUser.entries()) {
      const user = this.getUserById(uid);
      if (!user) continue;
      const recentEarns = list.filter(
        (t) => t.type === 'earn_post' && new Date(t.createdAt).getTime() >= oneDayAgo
      );
      const earnedSum = recentEarns.reduce((sum, t) => sum + t.amount, 0);
      if (recentEarns.length >= 15 || earnedSum >= 25) {
        alerts.push({
          userId: uid,
          username: user.username,
          severity: earnedSum >= 50 ? 'high' : 'medium',
          recentPoints: earnedSum,
          reason: `Unusually high 24h point gain (${earnedSum} pts across ${recentEarns.length} events)`,
        });
      }
      const largeAdjusts = list.filter((t) => t.type === 'admin_adjust' && Math.abs(t.amount) >= 500);
      if (largeAdjusts.length > 0) {
        alerts.push({
          userId: uid,
          username: user.username,
          severity: 'medium',
          recentPoints: largeAdjusts[0].amount,
          reason: `Large manual point adjustment recorded (${largeAdjusts[0].amount} pts)`,
        });
      }
    }
    return alerts;
  }

  public getRichAnalyticsSummary() {
    const allUsers = this.data.users || [];
    const users = allUsers.filter((u) => !isUserDeleted(u));
    const allPosts = this.data.posts || [];
    const posts = allPosts.filter((p) => !isPostDeleted(p));
    const likes = this.data.likes || [];
    const comments = this.data.comments || [];
    const payments = this.data.payments || [];
    const ptxs = this.data.pointTransactions || [];
    const reports = this.data.reports || [];

    let photoCount = 0;
    let videoCount = 0;
    for (const p of posts) {
      if (Array.isArray(p.media) && p.media.length > 0) {
        for (const m of p.media) {
          if (m.mediaType === 'video') videoCount++;
          else photoCount++;
        }
      } else if (p.videoUrl) {
        videoCount++;
      } else if (p.image) {
        photoCount++;
      }
    }

    let monthlyPremiumUsers = 0;
    let yearlyPremiumUsers = 0;
    let lifetimePremiumUsers = 0;
    for (const u of users) {
      const st = this.getUserSubscriptionStatus(u.id);
      if (st.isPremium) {
        if (st.plan === 'yearly') yearlyPremiumUsers++;
        else if (st.plan === 'lifetime') lifetimePremiumUsers++;
        else monthlyPremiumUsers++;
      }
    }

    const totalLikes = likes.length + posts.reduce((acc, p) => acc + Math.max(0, p.likes || 0), 0);
    const totalComments = comments.filter((c) => c.status === 'visible').length;
    const totalPointsEarned = ptxs
      .filter((t) => t.amount > 0 && (t.type === 'earn_post' || t.type === 'earn_quiz' || t.type === 'admin_adjust'))
      .reduce((acc, t) => acc + t.amount, 0);
    const totalPointsRedeemed = Math.abs(
      ptxs.filter((t) => t.type === 'redeem').reduce((acc, t) => acc + t.amount, 0)
    );
    const totalPointsBalance = users.reduce((acc, u) => acc + Math.max(0, u.rewardPoints || 0), 0);
    const succeededPayments = payments.filter((p) => p.status === 'succeeded');
    const totalRevenueJpy = succeededPayments.reduce((acc, p) => acc + (p.amount || 0), 0);

    return {
      pendingRegistrations: users.filter((u) => u.status === 'pending').length,
      deactivatedUsers: users.filter((u) => u.status === 'deactivated' || u.status === 'rejected').length,
      deletedUsers: allUsers.filter((u) => isUserDeleted(u)).length,
      deletedPosts: allPosts.filter((p) => isPostDeleted(p)).length,
      photoCount,
      videoCount,
      totalMediaItems: photoCount + videoCount,
      totalLikes,
      totalComments,
      openReports: reports.filter((r) => r.status === 'open').length,
      monthlyPremiumUsers,
      yearlyPremiumUsers,
      lifetimePremiumUsers,
      totalPointsEarned,
      totalPointsRedeemed,
      totalPointsBalance,
      totalPaymentTransactions: payments.length,
      succeededPaymentsCount: succeededPayments.length,
      totalRevenueJpy,
    };
  }
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isValidTimeZone(tz?: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getDateStringInTimeZone(timeZone = 'Asia/Tokyo', now = new Date()): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'Asia/Tokyo';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || now.getUTCDate());

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getCurrentWeekWindow(timeZone = 'Asia/Tokyo', now = new Date()): {
  weekStartDate: string;
  weekEndDate: string;
  todayDate: string;
  todayDayKey: MealPlanDayKey;
  timezone: string;
  days: Array<{ dayKey: MealPlanDayKey; date: string }>;
} {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'Asia/Tokyo';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || now.getUTCDate());

  const localDayUtc = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = localDayUtc.getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const offsetFromMonday = (dayOfWeek + 6) % 7;

  const fmtDate = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

  const days: Array<{ dayKey: MealPlanDayKey; date: string }> = MEAL_PLAN_DAY_KEYS.map((dayKey, idx) => {
    const dt = new Date(Date.UTC(year, month - 1, day - offsetFromMonday + idx));
    return { dayKey, date: fmtDate(dt) };
  });

  return {
    weekStartDate: days[0].date,
    weekEndDate: days[6].date,
    todayDate: fmtDate(localDayUtc),
    todayDayKey: MEAL_PLAN_DAY_KEYS[offsetFromMonday],
    timezone: safeTz,
    days,
  };
}

export const db = new DatabaseStore();
