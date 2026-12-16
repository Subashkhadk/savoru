import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token =
    localStorage.getItem('savoru_user_token') ||
    localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export interface MediaAttachment {
  id: string;
  postId?: string;
  url: string;
  mediaType: 'image' | 'video';
  caption?: string;
  displayOrder?: number;
  createdAt?: string;
  mimeType?: string;
  thumbnailUrl?: string;
  size?: number;
  name?: string;
}

export interface SocialPost {
  id: string;
  author: {
    id: string;
    username: string;
    name?: string;
    avatar: string;
  };
  dish: string;
  image: string;
  videoUrl?: string;
  media?: MediaAttachment[];
  hashtags?: string[];
  description: string;
  location: string;
  likes: number;
  likesCount?: number;
  likedByMe?: boolean;
  likedUsersPreview?: Array<{ userId: string; username: string; avatar: string }>;
  commentsCount?: number;
  sharesCount?: number;
  isFollowedByMe?: boolean;
  isFeatured?: boolean;
  isSponsored?: boolean;
  category: string;
  status: 'published' | 'flagged' | 'hidden' | 'draft';
  repostOf?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PostCommentItem {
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

export interface PublicUserProfile {
  id: string;
  name: string;
  username: string;
  avatar: string;
  coverPhoto?: string;
  bio?: string;
  country?: string;
  city?: string;
  createdAt: string;
  isPremium?: boolean;
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
  isFollowedByMe?: boolean;
  postsCount: number;
  totalLikesReceived: number;
}

export interface UserNotification {
  id: string;
  userId: string;
  type: 'like' | 'comment' | 'reply' | 'follow' | 'registration_pending' | 'account_status' | 'report' | 'system';
  title: string;
  message: string;
  actorId?: string;
  actorUsername?: string;
  actorAvatar?: string;
  referenceId?: string;
  read: boolean;
  createdAt: string;
}

export const authService = {
  login: async (credentials: { identifier?: string; email?: string; username?: string; password: string }) => {
    const res = await api.post('/auth/login', credentials);
    if (res.data?.token) {
      localStorage.setItem('savoru_user_token', res.data.token);
      localStorage.setItem('savoru_user_profile', JSON.stringify(res.data.user));
    }
    return res;
  },
  googleLogin: async (idToken: string) => {
    const res = await api.post('/auth/google', { idToken });
    if (res.data?.token) {
      localStorage.setItem('savoru_user_token', res.data.token);
      localStorage.setItem('savoru_user_profile', JSON.stringify(res.data.user));
    }
    return res;
  },
  register: async (data: {
    name: string;
    username: string;
    email: string;
    password: string;
    country?: string;
    bio?: string;
    avatar?: string;
    preferredLanguage?: string;
  }) => {
    const res = await api.post('/auth/register', data);
    if (res.data?.token) {
      localStorage.setItem('savoru_user_token', res.data.token);
      localStorage.setItem('savoru_user_profile', JSON.stringify(res.data.user));
    }
    return res;
  },
  getMe: () => api.get('/auth/me'),
  updateProfile: (data: {
    name?: string;
    bio?: string;
    country?: string;
    city?: string;
    locationRegion?: string;
    locationCountryCode?: string;
    locationFlag?: string;
    locationLat?: number | null;
    locationLng?: number | null;
    locationSource?: 'manual' | 'gps' | '';
    avatar?: string;
    coverPhoto?: string;
    preferredLanguage?: string;
  }) => api.patch('/auth/profile', data),
  updateMyLanguage: (preferredLanguage: string) =>
    api.patch('/users/me', { preferredLanguage }),
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    api.post('/auth/change-password', data),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data: { email: string; code: string; newPassword: string }) =>
    api.post('/auth/reset-password', data),
  logout: () => {
    localStorage.removeItem('savoru_user_token');
    localStorage.removeItem('savoru_user_profile');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  },
};

export const mediaService = {
  uploadAvatar: (file: File, onUploadProgress?: (percent: number) => void) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<{ file: MediaAttachment }>('/media/avatar', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onUploadProgress && evt.total) {
          onUploadProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
  },
  uploadFiles: (files: File[], onUploadProgress?: (percent: number) => void) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    return api.post<{ files: MediaAttachment[] }>('/media/upload', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onUploadProgress && evt.total) {
          onUploadProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
  },
};

export const postService = {
  getPosts: (params?: { category?: string; hashtag?: string; authorId?: string; q?: string }) =>
    api.get<SocialPost[]>('/posts', { params }),
  getPostById: (id: string) => api.get<SocialPost>(`/posts/${encodeURIComponent(id)}`),
  createPost: (data: {
    dish: string;
    description?: string;
    location?: string;
    locationCountry?: string;
    locationCity?: string;
    locationLat?: number;
    locationLng?: number;
    category?: string;
    media?: MediaAttachment[];
    hashtags?: string[] | string;
    image?: string;
    videoUrl?: string;
    status?: 'published' | 'draft';
    repostOf?: string;
  }) => api.post('/posts', data),
  updatePost: (
    id: string,
    data: {
      dish?: string;
      description?: string;
      location?: string;
      locationCountry?: string;
      locationCity?: string;
      locationLat?: number;
      locationLng?: number;
      category?: string;
      media?: MediaAttachment[];
      image?: string;
      videoUrl?: string;
      hashtags?: string[] | string;
      status?: 'published' | 'draft';
    }
  ) => api.patch<SocialPost>(`/posts/${id}`, data),
  deletePost: (id: string) => api.delete(`/posts/${id}`),
  toggleLike: (id: string) =>
    api.post<{ liked: boolean; postId: string; likesCount: number; likedUsersPreview: any[] }>(
      `/posts/${id}/like`
    ),
  getLikes: (id: string) => api.get(`/posts/${id}/likes`),
  sharePost: (id: string) => api.post<{ postId: string; sharesCount: number }>(`/posts/${id}/share`),
  getComments: (id: string, params?: { limit?: number; offset?: number }) =>
    api.get<{
      postId: string;
      comments: PostCommentItem[];
      totalCount?: number;
      totalRootCount?: number;
      hasMore?: boolean;
    }>(`/posts/${id}/comments`, { params }),
  addComment: (id: string, text: string, parentId?: string | null) =>
    api.post<{ comment: PostCommentItem; commentsCount: number }>(`/posts/${id}/comments`, {
      text,
      parentId,
    }),
  editComment: (commentId: string, text: string) =>
    api.patch<{ comment: PostCommentItem }>(`/comments/${commentId}`, { text }),
  deleteComment: (commentId: string) =>
    api.delete<{ deleted: boolean; commentId: string; commentsCount: number }>(
      `/comments/${commentId}`
    ),
};

export interface FollowListUser {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio?: string;
  country?: string;
  isPremium?: boolean;
  isFollowedByMe: boolean;
  followsMe?: boolean;
  isSelf?: boolean;
  followedAt?: string;
}

export interface FollowListResponse {
  users: FollowListUser[];
  totalCount: number;
  followersCount: number;
  followingCount: number;
  hasMore: boolean;
  nextOffset: number;
}

export const socialService = {
  toggleFollow: (userId: string) =>
    api.post<{
      following: boolean;
      followersCount: number;
      followingCount: number;
      isFollowing: boolean;
      isFollowedByMe: boolean;
      followerFollowingCount?: number;
      followerFollowersCount?: number;
    }>(`/users/${encodeURIComponent(userId)}/follow`),
  unfollow: (userId: string) =>
    api.delete<{
      following: boolean;
      followersCount: number;
      followingCount: number;
      isFollowing: boolean;
      isFollowedByMe: boolean;
      followerFollowingCount?: number;
      followerFollowersCount?: number;
    }>(`/users/${encodeURIComponent(userId)}/follow`),
  getFollowers: (
    userIdOrUsername: string,
    params?: { q?: string; limit?: number; offset?: number }
  ) =>
    api.get<FollowListResponse>(
      `/users/${encodeURIComponent(userIdOrUsername)}/followers`,
      { params }
    ),
  getFollowing: (
    userIdOrUsername: string,
    params?: { q?: string; limit?: number; offset?: number }
  ) =>
    api.get<FollowListResponse>(
      `/users/${encodeURIComponent(userIdOrUsername)}/following`,
      { params }
    ),
  getUserProfile: (userIdOrUsername: string) =>
    api.get<{ user: PublicUserProfile; posts: SocialPost[] }>(
      `/users/${encodeURIComponent(userIdOrUsername)}/profile`
    ),
  reportContent: (data: {
    targetType: 'post' | 'comment' | 'user';
    targetId: string;
    reason: string;
    details?: string;
  }) => api.post('/reports', data),
  getNotifications: () =>
    api.get<{ notifications: UserNotification[]; unreadCount: number }>('/notifications'),
  markNotificationsRead: (notificationId?: string) =>
    api.post('/notifications/read', notificationId ? { notificationId } : {}),
  getPublicStatus: () => api.get('/public/status'),
  getPublicCms: () => api.get('/public/cms'),
  registerForEvent: (eventId: string) => api.post(`/events/${eventId}/register`),
};

export interface GeoLocationInfo {
  name: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  flag: string;
  lat: number;
  lng: number;
  formattedAddress: string;
  source: 'google_geocoding' | 'openstreetmap_nominatim' | 'fallback';
}

export interface PlacePhotoAttribution {
  displayName?: string;
  uri?: string;
}

export interface DiscoveredPlace {
  placeId: string;
  source: 'google_places' | 'openstreetmap';
  section: 'restaurant' | 'hotel' | 'destination';
  categoryTag: 'restaurant' | 'street_food' | 'cafe' | 'food_market' | 'hotel' | 'tourist_destination';
  name: string;
  primaryType: string;
  cuisineOrCategory: string;
  address: string;
  lat: number;
  lng: number;
  distanceKm: number | null;
  rating: number | null;
  reviewsCount: number | null;
  priceRange: string | null;
  priceLevel: string | null;
  openNow: boolean | null;
  openingHours: string[] | null;
  phone: string | null;
  website: string | null;
  googleMapsUri: string | null;
  directionsUri: string;
  photoUrl: string | null;
  photoAttributions: PlacePhotoAttribution[];
  signatureHighlights: string[];
  editorialSummary: string | null;
}

export interface FamousLocalFood {
  slug: string;
  englishName: string;
  localName: string;
  nativeScript?: string;
  dishType: string;
  originCountry: string;
  originRegion: string;
  countryCode: string;
  flag: string;
  shortDescription: string;
  culturalBackground: string;
  keyIngredients: string[];
  howItsEaten?: string;
  imageUrl: string | null;
  imageSource: 'wikimedia_commons' | 'wikipedia' | 'unavailable';
  descriptionSource: 'ai_cultural_guide' | 'wikipedia_summary' | 'culinary_archive';
  diningSearchTerm: string;
  suggestedPlaces: Array<{
    placeId: string;
    name: string;
    rating: number | null;
    address: string;
    distanceKm: number | null;
  }>;
}

export interface DestinationDiscoveryPayload {
  location: GeoLocationInfo;
  overview: {
    title: string;
    summary: string;
    imageUrl: string | null;
    wikipediaUrl: string | null;
    source: string;
  };
  famousFoods: FamousLocalFood[];
  restaurants: DiscoveredPlace[];
  hotels: DiscoveredPlace[];
  foodDestinations: DiscoveredPlace[];
  communityPosts: Array<SocialPost & { distanceKm?: number | null; isLocationMatch?: boolean }>;
  matchedCommunityCount: number;
  placesProvider: string;
}

export interface PlaceDetailFull extends DiscoveredPlace {
  photos: Array<{ url: string; attributions: PlacePhotoAttribution[] }>;
  reviews: Array<{
    authorName: string;
    authorPhotoUri?: string;
    rating: number | null;
    relativeTime: string;
    text: string;
  }>;
  amenities: string[];
  googleMapsLinks?: {
    placeUri?: string;
    directionsUri?: string;
    reviewsUri?: string;
    photosUri?: string;
  };
}

export const discoveryService = {
  geocodeCoords: (lat: number, lng: number, signal?: AbortSignal) =>
    api.get<{ location: GeoLocationInfo }>('/discover/geocode', { params: { lat, lng }, signal }),
  geocodeQuery: (q: string, signal?: AbortSignal) =>
    api.get<{ location: GeoLocationInfo }>('/discover/geocode', { params: { q }, signal }),
  autocomplete: (input: string, lat?: number, lng?: number, signal?: AbortSignal) =>
    api.get<{ suggestions: any[] }>('/discover/autocomplete', { params: { input, lat, lng }, signal }),
  exploreLocation: (
    params: { lat?: number; lng?: number; q?: string; radius?: number },
    signal?: AbortSignal
  ) => api.get<DestinationDiscoveryPayload>('/discover/location', { params, signal }),
  getPlaceDetail: (
    placeId: string,
    params?: { originLat?: number; originLng?: number },
    signal?: AbortSignal
  ) =>
    api.get<{ place: PlaceDetailFull }>(`/discover/place/${encodeURIComponent(placeId)}`, {
      params,
      signal,
    }),
  getFoodDetail: (
    params: { name: string; country?: string; city?: string; lat?: number; lng?: number },
    signal?: AbortSignal
  ) =>
    api.get<{
      food: any;
      whereToTry: DiscoveredPlace[];
      relatedPosts: SocialPost[];
    }>('/discover/food', { params, signal }),
  getAdaptiveFeed: (
    params: {
      lat?: number;
      lng?: number;
      city?: string;
      country?: string;
      countryCode?: string;
      tab?: string;
      category?: string;
      hashtag?: string;
    },
    signal?: AbortSignal
  ) => api.get('/discover/feed', { params, signal }),
  searchGlobal: (
    params: { q: string; lat?: number; lng?: number },
    signal?: AbortSignal
  ) => api.get('/discover/search', { params, signal }),
};

export interface AiChatSource {
  title: string;
  url: string;
}

export interface AiChatMessageDto {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  model?: string;
  sources?: AiChatSource[];
  isError?: boolean;
}

export interface AiConversationDto {
  id: string;
  userId?: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: AiChatMessageDto[];
}

export const aiService = {
  chat: (
    message: string,
    history?: Array<{ sender: 'user' | 'ai'; text: string }>,
    options?: { bypassCooldown?: boolean }
  ) =>
    api.post<{
      reply: string;
      model?: string;
      provider?: string;
      sources?: AiChatSource[];
      latencyMs?: number;
      cached?: boolean;
    }>('/ai/chat', {
      message,
      history,
      ...(options?.bypassCooldown ? { bypassCooldown: true } : {}),
    }),
  getConversations: () =>
    api.get<{ conversations: AiConversationDto[] }>('/ai/conversations'),
  saveConversation: (conversation: AiConversationDto) =>
    api.put<{ conversation: AiConversationDto }>(
      `/ai/conversations/${encodeURIComponent(conversation.id)}`,
      conversation
    ),
  deleteConversation: (id: string) =>
    api.delete<{ success: boolean }>(`/ai/conversations/${encodeURIComponent(id)}`),
  clearConversations: () => api.delete<{ success: boolean }>('/ai/conversations'),
  recommend: (context: any) => api.post('/ai/recommend', context),
  getNutrition: (recipeData: any, bypassCooldown = false) =>
    api.post<{
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      cached?: boolean;
    }>('/ai/nutrition', { recipeData, ...(bypassCooldown ? { bypassCooldown: true } : {}) }),
};

export const translationService = {
  translate: (params: {
    text?: string;
    texts?: string[];
    targetLang: string;
    sourceLang?: string;
  }) =>
    api.post<{
      targetLang: string;
      translatedText: string;
      detectedSourceLang: string;
      alreadyInTargetLang?: boolean;
      cached: boolean;
      translations: Array<{
        original: string;
        translated: string;
        detectedSourceLang: string;
        alreadyInTargetLang?: boolean;
        cached: boolean;
        failed?: boolean;
      }>;
    }>('/translate', params),
};

export interface MealPlanEntryDto {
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

export interface MealPlanRecommendationDto {
  postId: string;
  dish: string;
  image: string;
  category: string;
  location: string;
  description: string;
  hashtags: string[];
  likesCount: number;
  createdAt: string;
  author: {
    id: string;
    username: string;
    name: string;
    avatar: string;
  };
}

export interface MealPlanWeekPayload {
  weekStartDate: string;
  weekEndDate: string;
  todayDate: string;
  todayDayKey: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
  timezone: string;
  days: Array<{ dayKey: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun'; date: string }>;
  schedule: Record<string, MealPlanEntryDto[]>;
  updatedAt: string | null;
  hasSavedPlan: boolean;
  historyCount?: number;
}

export const mealPlannerService = {
  getRecommendations: (params?: { q?: string; category?: string }) =>
    api.get<{
      recommendations: MealPlanRecommendationDto[];
      total: number;
      categories: string[];
    }>('/meal-planner/recommendations', { params }),
  getCurrentWeekPlan: () => api.get<MealPlanWeekPayload>('/meal-planner/current'),
  saveCurrentWeekPlan: (schedule: Record<string, MealPlanEntryDto[]>) =>
    api.put<MealPlanWeekPayload>('/meal-planner/current', { schedule }),
  clearCurrentWeekPlan: () =>
    api.delete<MealPlanWeekPayload & { cleared: boolean }>('/meal-planner/current'),
};

export interface KujiDishDto {
  id: string;
  budgetTier: string;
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

export const kujiService = {
  getDishes: (params?: { budget?: string; category?: string }) =>
    api.get<{
      dishes: KujiDishDto[];
      budgetTiers: string[];
      categories: string[];
      totalActive: number;
    }>('/public/kuji', { params }),
  draw: (budget: number | string) =>
    api.post<{
      prize: KujiDishDto;
      matchedTier: string;
      poolSize: number;
    }>('/public/kuji/draw', { budget }),
};

export interface QuizStepStatusDto {
  questionOrder: number;
  status: 'answered' | 'current' | 'locked';
  isCorrect?: boolean;
}

export interface QuizQuestionPublicDto {
  id: string;
  questionOrder: number;
  category: string;
  prompt: string;
  options: string[];
  imageUrl: string | null;
}

export interface QuizAnsweredQuestionDto extends QuizQuestionPublicDto {
  selectedIndex: number;
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
  answeredAt: string;
}

export interface QuizResultSummaryDto {
  isPerfect: boolean;
  score: number;
  totalQuestions: number;
  title: string;
  message: string;
  subtext: string;
}

export interface TodayQuizPayloadDto {
  available: boolean;
  requiresAuth?: boolean;
  date: string;
  timezone: string;
  message?: string;
  rewardPointsPerPerfect?: number;
  quiz?: {
    id: string;
    title: string;
    category: string;
    scheduledDate: string;
    totalQuestions: number;
  };
  attempt?: {
    id: string | null;
    status: 'not_started' | 'in_progress' | 'completed';
    currentStep: number;
    answeredCount: number;
    score: number;
    pointAwarded: boolean;
    startedAt: string | null;
    completedAt: string | null;
  } | null;
  steps?: QuizStepStatusDto[];
  answeredQuestions?: QuizAnsweredQuestionDto[];
  currentQuestion?: QuizQuestionPublicDto | null;
  resultSummary?: QuizResultSummaryDto | null;
  userPoints?: {
    rewardPoints: number;
    availablePoints: number;
  };
}

export interface QuizAnswerSubmitResponseDto {
  date: string;
  timezone: string;
  questionId: string;
  questionOrder: number;
  selectedIndex: number;
  isCorrect: boolean;
  correctIndex: number;
  explanation: string;
  attempt: {
    id: string;
    status: 'in_progress' | 'completed';
    currentStep: number;
    answeredCount: number;
    score: number;
    pointAwarded: boolean;
    completedAt: string | null;
  };
  justAwardedPoint: boolean;
  resultSummary: QuizResultSummaryDto | null;
  userPoints: {
    rewardPoints: number;
    availablePoints: number;
  };
}

export interface UserQuizHistoryItemDto {
  attemptId: string;
  quizId: string;
  quizDate: string;
  status: 'in_progress' | 'completed';
  score: number;
  pointAwarded: boolean;
  startedAt: string;
  completedAt: string | null;
  quizTitle: string;
  quizCategory: string;
}

export const dailyQuizService = {
  getToday: () => api.get<TodayQuizPayloadDto>('/quiz/today'),
  submitAnswer: (params: { questionId: string; selectedIndex: number; date?: string }) =>
    api.post<QuizAnswerSubmitResponseDto>('/quiz/today/answer', params),
  getHistory: () =>
    api.get<{ todayDate: string; timezone: string; history: UserQuizHistoryItemDto[] }>(
      '/quiz/history'
    ),
};

export default api;
