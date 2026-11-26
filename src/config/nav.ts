/**
 * Single source of truth for app navigation.
 *
 * Before this file the same link lists were hand-written in the header, the
 * dashboard sidebar and the mobile bottom bar, which is how they drifted apart.
 * Every surface now derives its items from here:
 *   header        → buildPublicNav
 
 *   bottom tabs   → buildBottomTabs
 */
import type { TFunction } from "i18next";
import {
  Home,
  Search,
  Heart,
  MessageSquare,
  Bot,
  Building2,
  Users,
  Newspaper,
  HelpCircle,
  UserPlus,
  LayoutDashboard,
  CalendarDays,
  MapPin,
  Bell,
  User,
  ShoppingCart,
  Inbox,
  Settings,
  HeartHandshake,
  Lightbulb,
  HeartPulse,
  Wand2,
  ShieldCheck,
  HandHeart,
  BookOpen,
} from "lucide-react";
import { aiBrand } from "../../supabase/functions/_shared/ai-prompts";

export type NavItem = {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string | undefined }>;
  badge?: string | undefined;
  /** Header menu column: features & guides first, resources second. */
  group?: "features" | "resources" | undefined;
};

const WORKSPACE_PATH_PREFIXES = [
  "/dashboard",
  "/cared-ones",
  "/care-circle",
  "/group",
  "/join",
  "/inbox",
  "/messages",
  "/chat",
  "/calendar",
  "/appointments",
  "/bookings",
  "/tasks",
  "/check-ins",
  "/checkin",
  "/medicine",
  "/notifications",
  "/profile",
  "/settings",
  "/documents",
  "/places",
  "/ai",
  "/assistant",
  "/companion",
  "/ai-companion",
  "/onboarding",
  "/caregiver-setting",
  "/cart",
  "/order-confirmation",
  "/favorite-caregiver",
  "/find",
] as const;

export function isWorkspacePath(pathname: string) {
  return WORKSPACE_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

type SiteLike = {
  id: string;
  family?: string | undefined;
  /** Release feature switches; missing means the full internal build. */
  features?: { paidCaregivers: boolean; facilities: boolean; community: boolean } | undefined;
  navLabels: {
    careGroups: string;
    caredOnes: string;
    findCare?: string | undefined;
    dashboard?: string | undefined;
    gpsTracking?: string | undefined;
    awareD?: string | undefined;
    careD?: string | undefined;
    copeD?: string | undefined;
    safeD?: string | undefined;
    accompanieD?: string | undefined;
  };
};


type Opts = {
  site: SiteLike;
  t: TFunction;
  isChinese?: boolean | undefined;
  /** Include a Home/Dashboard entry first (sidebar does, header does not). */
  withHome?: boolean | undefined;
};


/** Public entries: visible to everyone, signed in or not. */
export function buildPublicNav({ site, t, isChinese, withHome }: Opts): NavItem[] {
  const isChallenged = site.family === "challenged";
  const isCareCNC = site.id === "carecnc";
  const paidCare = site.features?.paidCaregivers !== false;
  const facilities = site.features?.facilities !== false;
  const community = site.features?.community !== false;
  const home: NavItem[] = withHome ? [{ title: t("nav.dashboard"), url: "/", icon: Home }] : [];

  if (isChallenged) {
    return [
      ...home,
      { title: t("nav.awareD"), url: "/awared", icon: Search, group: "features" as const },
      { title: t("nav.careD"), url: "/cared", icon: Heart, group: "features" as const },
      { title: t("nav.copeD"), url: "/coped", icon: Heart, group: "features" as const },
      { title: t("nav.safeD"), url: "/safed", icon: Heart, group: "features" as const },
      { title: t("nav.accompanieD"), url: "/accompanied", icon: Heart, group: "features" as const },
      ...(paidCare
        ? [
            { title: t("nav.findCaregivers"), url: "/search-caregiver", icon: Search, group: "features" as const },
            { title: t("nav.findLocalCompanion"), url: "/search-local-caregiver", icon: Heart, group: "features" as const },
            { title: t("nav.findRemoteCompanion"), url: "/search-remote-caregiver", icon: MessageSquare, group: "features" as const },
          ]
        : []),
      { title: t("nav.aiCompanion"), url: "/ai-companion", icon: Bot, badge: aiBrand(isChinese ? "zh" : "en"), group: "features" as const },
      ...(facilities ? [{ title: t("nav.seniorFacilities"), url: "/search-care-facility", icon: Building2, group: "resources" as const }] : []),
      { title: isChinese ? t("nav.united") : site.navLabels.careGroups, url: "/care-circle", icon: Users, group: "features" as const },
      ...(community ? [{ title: t("nav.community"), url: "/community", icon: Newspaper, group: "resources" as const }] : []),
      { title: t("nav.articles"), url: "/articles", icon: Newspaper, group: "resources" as const },
      { title: t("nav.howItWorks"), url: "/how-it-works", icon: HelpCircle, group: "resources" as const },
      { title: isChinese ? "帮助中心" : "Help center", url: "/help", icon: HelpCircle, group: "resources" as const },
    ];
  }

  return [
    ...home,
    { title: t("nav.careGroups"), url: "/care-circle", icon: Users, group: "features" as const },
    ...(paidCare ? [{ title: t("nav.findCare"), url: "/search", icon: Search, group: "features" as const }] : []),
    ...(isCareCNC || !community ? [] : [{ title: t("nav.community"), url: "/community", icon: Newspaper, group: "resources" as const }]),
    { title: t("nav.articles"), url: "/articles", icon: Newspaper, group: "resources" as const },
    { title: t("nav.howItWorks"), url: "/how-it-works", icon: HelpCircle, group: "resources" as const },
    { title: isChinese ? "帮助中心" : "Help center", url: "/help", icon: HelpCircle, group: "resources" as const },
    ...(paidCare ? [{ title: t("nav.becomeCaregiver"), url: "/caregiver-setting", icon: UserPlus, group: "features" as const }] : []),
  ];
}


/** The four fixed tabs of the mobile bottom bar (the 5th slot is "More"). */
export function buildBottomTabs({ site, t, isChinese }: Opts): NavItem[] {
  const isChallenged = site.family === "challenged";
  const caredOnesLabel = isChinese ? "被护理者" : site.navLabels.caredOnes;
  const careGroupLabel = isChinese
    ? isChallenged
      ? "护理群组"
      : "照护小组"
    : isChallenged
      ? "Care Teams"
      : site.navLabels.careGroups;

  return [
    { title: isChinese ? "首页" : "Home", url: "/dashboard", icon: LayoutDashboard },
    { title: caredOnesLabel, url: "/cared-ones", icon: Heart },
    { title: careGroupLabel, url: "/care-circle", icon: Users, group: "features" as const },
    { title: isChinese ? "收件箱" : "Inbox", url: "/inbox", icon: Inbox },
  ];
}
