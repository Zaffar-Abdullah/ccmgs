import {
  Activity, Award, BadgeCheck, Bell, Building2, CalendarDays, ChartColumn, Compass, Gauge, House,
  MapPin, Megaphone, MessagesSquare, ScrollText, Settings, Shield, Ticket, User, Users, type LucideIcon,
} from "lucide-react";
import type { NavIcon } from "@/config/navigation";

export const NAV_ICONS: Record<NavIcon, LucideIcon> = {
  home: House, bell: Bell, user: User, users: Users, compass: Compass, megaphone: Megaphone,
  messages: MessagesSquare, shield: Shield, calendar: CalendarDays, ticket: Ticket, award: Award,
  gauge: Gauge, "badge-check": BadgeCheck, building: Building2, chart: ChartColumn, "map-pin": MapPin,
  scroll: ScrollText, activity: Activity, settings: Settings,
};
