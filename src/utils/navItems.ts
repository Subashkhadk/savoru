import {
  Home,
  Compass,
  PlusCircle,
  Sparkles,
  User,
  Calendar,
  Gift,
  Bell,
  Trophy,
} from 'lucide-react';

export interface NavItem {
  name: string;
  jpName?: string;
  path: string;
  icon: any;
  badge?: string;
  description?: string;
}

// Items featured inside the Top Bar Hamburger Drawer
export const hamburgerMenuItems: NavItem[] = [
  {
    name: 'Explore Map',
    jpName: '文化料理マップ',
    path: '/explore',
    icon: Compass,
    description: 'Discover authentic world cuisines & local culinary hotspots',
    badge: 'Interactive',
  },
  {
    name: 'Food Kuji',
    jpName: '予算別フードくじ',
    path: '/kuji',
    icon: Gift,
    description: 'Spin for gourmet rewards & meal ideas tailored to your budget',
    badge: 'Popular',
  },
  {
    name: 'SAVORU AI',
    jpName: 'AIコンシェルジュ',
    path: '/ai',
    icon: Sparkles,
    description: 'Real-time culinary advice, substitutions & food discovery',
    badge: 'Gemini',
  },
  {
    name: 'Meal Planner',
    jpName: '週間献立プラン',
    path: '/planner',
    icon: Calendar,
    description: 'Organize your weekly food journey & saved cultural recipes',
  },
  {
    name: 'Daily Food Quiz',
    jpName: '毎日グルメクイズ',
    path: '/quiz',
    icon: Trophy,
    description: 'Answer 5 daily food culture questions to earn +1 SAVORU Point',
    badge: '+1 Pt',
  },
];

// Items on the Bottom Navigation Bar
export const footerNavItems = [
  { name: 'Home', path: '/', icon: Home },
  { name: 'Explore', path: '/explore', icon: Compass },
  { name: 'Create Post', path: '/profile?action=create', icon: PlusCircle, isAction: true },
  { name: 'Notifications', path: '/notifications', icon: Bell },
  { name: 'Profile', path: '/profile', icon: User },
];
