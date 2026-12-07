import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { authService, socialService, UserNotification } from '../services/api';

export type AccountStatus = 'approved' | 'active' | 'pending' | 'rejected' | 'suspended' | 'deactivated';

export function isUserApprovedStatus(status?: string): boolean {
  return status === 'approved' || status === 'active';
}

export interface AppUser {
  id: string;
  name?: string;
  username: string;
  email: string;
  role: 'user' | 'admin' | 'super_admin';
  status: AccountStatus;
  isApproved?: boolean;
  rejectionReason?: string;
  country?: string;
  city?: string;
  locationRegion?: string;
  locationCountryCode?: string;
  locationFlag?: string;
  locationLat?: number | null;
  locationLng?: number | null;
  locationSource?: 'manual' | 'gps' | '' | string;
  preferredLanguage?: string;
  bio?: string;
  avatar: string;
  coverPhoto?: string;
  isPremium?: boolean;
  rewardPoints?: number;
  availablePoints?: number;
  followersCount?: number;
  followingCount?: number;
  createdAt?: string;
}

type SocialEventHandler = (payload: any) => void;

interface AuthContextValue {
  user: AppUser | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticatedActive: boolean;
  isPendingApproval: boolean;
  notifications: UserNotification[];
  unreadCount: number;
  wsConnected: boolean;
  refreshMe: () => Promise<AppUser | null>;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  setSession: (token: string, user: AppUser) => void;
  logout: () => void;
  subscribe: (eventType: string, handler: SocialEventHandler) => () => void;
}

export function getStoredAuthToken(): string | null {
  return (
    localStorage.getItem('savoru_user_token') ||
    localStorage.getItem('accessToken')
  );
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(() => {
    try {
      const raw = localStorage.getItem('savoru_user_profile');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState<string | null>(() => getStoredAuthToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const listenersRef = useRef<Map<string, Set<SocialEventHandler>>>(new Map());

  const subscribe = useCallback((eventType: string, handler: SocialEventHandler) => {
    let set = listenersRef.current.get(eventType);
    if (!set) {
      set = new Set();
      listenersRef.current.set(eventType, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }, []);

  const dispatchSocialEvent = useCallback((type: string, payload: any) => {
    const exact = listenersRef.current.get(type);
    if (exact) {
      exact.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          console.error('Social event handler error:', err);
        }
      });
    }
    const wildcard = listenersRef.current.get('*');
    if (wildcard) {
      wildcard.forEach((fn) => {
        try {
          fn({ type, payload });
        } catch {}
      });
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!getStoredAuthToken()) return;
    try {
      const res = await socialService.getNotifications();
      setNotifications(res.data?.notifications || []);
      setUnreadCount(res.data?.unreadCount || 0);
    } catch {
      // ignore
    }
  }, []);

  const refreshMe = useCallback(async (): Promise<AppUser | null> => {
    const activeToken = getStoredAuthToken();
    if (!activeToken) {
      setToken(null);
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const res = await authService.getMe();
      const fetched: AppUser | null = res.data?.user || null;
      if (fetched) {
        setToken(activeToken);
        setUser(fetched);
        localStorage.setItem('savoru_user_profile', JSON.stringify(fetched));
        await refreshNotifications();
      }
      return fetched;
    } catch {
      if (localStorage.getItem('savoru_user_token')) {
        localStorage.removeItem('savoru_user_token');
        localStorage.removeItem('savoru_user_profile');
      } else if (localStorage.getItem('accessToken')) {
        localStorage.removeItem('accessToken');
      }
      setToken(null);
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'savoru_user_token' || e.key === 'accessToken') {
        refreshMe();
      }
    };
    const handleAuthChanged = () => {
      refreshMe();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('savoru-auth-changed', handleAuthChanged);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('savoru-auth-changed', handleAuthChanged);
    };
  }, [refreshMe]);

  const setSession = useCallback(
    (newToken: string, newUser: AppUser) => {
      localStorage.setItem('savoru_user_token', newToken);
      localStorage.setItem('savoru_user_profile', JSON.stringify(newUser));
      setToken(newToken);
      setUser(newUser);
      refreshNotifications();
    },
    [refreshNotifications]
  );

  const logout = useCallback(() => {
    authService.logout();
    setToken(null);
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await socialService.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {}
  }, []);

  // Connect WebSocket (/ws/social) for real-time feed, likes, comments, notifications & status updates
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const activeToken = getStoredAuthToken();
      const wsUrl = `${protocol}//${window.location.host}/ws/social${
        activeToken ? `?token=${encodeURIComponent(activeToken)}` : ''
      }`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (!msg?.type) return;

          if (msg.type === 'notification:created' && msg.payload?.notification) {
            const incoming: UserNotification = msg.payload.notification;
            setNotifications((prev) => [incoming, ...prev.filter((n) => n.id !== incoming.id)]);
            setUnreadCount((c) => c + 1);
          } else if (msg.type === 'user:status_updated' && msg.payload) {
            setUser((prev) => {
              if (!prev || prev.id !== msg.payload.userId) return prev;
              const updated = {
                ...prev,
                status: msg.payload.status,
                rejectionReason: msg.payload.rejectionReason,
              };
              localStorage.setItem('savoru_user_profile', JSON.stringify(updated));
              return updated;
            });
          } else if (msg.type === 'points:updated' && msg.payload) {
            setUser((prev) => {
              if (!prev || prev.id !== msg.payload.userId) return prev;
              const updated = {
                ...prev,
                rewardPoints: msg.payload.rewardPoints ?? prev.rewardPoints,
                availablePoints: msg.payload.availablePoints ?? prev.availablePoints,
                isPremium: msg.payload.isPremium ?? prev.isPremium,
              };
              localStorage.setItem('savoru_user_profile', JSON.stringify(updated));
              return updated;
            });
          }

          dispatchSocialEvent(msg.type, msg.payload);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (unmounted) return;
        const delay = Math.min(15000, 1500 * Math.pow(1.6, attempt++));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [token, dispatchSocialEvent]);

  const isAuthenticatedActive = Boolean(
    token && user && (user.isApproved === true || isUserApprovedStatus(user.status))
  );
  const isPendingApproval = Boolean(token && user && user.status === 'pending');

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticatedActive,
        isPendingApproval,
        notifications,
        unreadCount,
        wsConnected,
        refreshMe,
        refreshNotifications,
        markAllNotificationsRead,
        setSession,
        logout,
        subscribe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function useSocialEvent(eventType: string, handler: SocialEventHandler) {
  const { subscribe } = useAuth();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return subscribe(eventType, (payload) => handlerRef.current(payload));
  }, [eventType, subscribe]);
}
