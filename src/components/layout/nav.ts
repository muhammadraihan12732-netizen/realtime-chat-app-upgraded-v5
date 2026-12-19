import {
  LayoutDashboard,
  MessageCircle,
  MapPin,
  Bell,
  User,
  Users,
  BarChart3,
  ShieldCheck,
  Settings,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: boolean;
}

export const navItems: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/tracking", label: "Tracking", icon: MapPin },
  { href: "/notifications", label: "Notifications", icon: Bell, badge: true },
  { href: "/contacts", label: "Contacts", icon: User },
  { href: "/groups", label: "Groups", icon: Users },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/insights", label: "Insights", icon: Sparkles },
  { href: "/admin", label: "Admin Panel", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];
