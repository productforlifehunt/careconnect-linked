import { Link, useNavigate, useLocation } from "@/lib/router-compat";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Menu, LogOut, LayoutDashboard, Bell, Heart, HelpCircle, CalendarDays, Users, MapPin, MessageSquare, Building2, Briefcase, Settings, ChevronDown, ShoppingCart } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useStandaloneMode } from "@/hooks/useStandaloneMode";
import { BrandMark } from "@/components/BrandMark";
import { buildPublicNav, type NavItem } from "@/config/nav";
import { useMyProfile } from "@/hooks/use-care-data";

function ResourceMenu({ items, isActive, moreLabel }: { items: NavItem[]; isActive: (url: string) => boolean; moreLabel: string }) {
  const availableRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const moreMeasureRef = useRef<HTMLSpanElement>(null);
  const [visibleCount, setVisibleCount] = useState(items.length);
  const itemKey = items.map((item) => `${item.url}:${item.title}`).join("|");

  useLayoutEffect(() => {
    const available = availableRef.current;
    const measure = measureRef.current;
    if (!available || !measure) return;

    const update = () => {
      const widths = Array.from(measure.children).map((child) => (child as HTMLElement).offsetWidth);
      const allWidth = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * 4;
      if (allWidth <= available.clientWidth) {
        setVisibleCount(items.length);
        return;
      }

      const moreWidth = (moreMeasureRef.current?.offsetWidth || 64) + 4;
      let used = moreWidth;
      let count = 0;
      for (const width of widths) {
        const nextWidth = used + width + (count > 0 ? 4 : 0);
        if (nextWidth > available.clientWidth) break;
        used = nextWidth;
        count += 1;
      }
      setVisibleCount(count);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(available);
    observer.observe(measure);
    return () => observer.disconnect();
  }, [itemKey, items]);

  const overflow = items.slice(visibleCount);
  return (
    <div ref={availableRef} className="relative flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
      {items.slice(0, visibleCount).map((item) => (
        <Link key={item.url} to={item.url} className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm transition-colors ${isActive(item.url) ? "bg-accent/50 font-medium text-primary" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"}`}>
          <item.icon className="h-3.5 w-3.5" />
          {item.title}
        </Link>
      ))}
      {overflow.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-9 shrink-0 gap-1 px-2.5 text-sm font-normal text-muted-foreground">
              {moreLabel}<ChevronDown className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[60] w-56 border bg-card shadow-lg">
            {overflow.map((item) => (
              <DropdownMenuItem key={item.url} asChild>
                <Link to={item.url} className="flex items-center gap-2">
                  <item.icon className="h-4 w-4" />{item.title}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div ref={measureRef} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 flex h-9 items-center gap-1 whitespace-nowrap opacity-0">
        {items.map((item) => <span key={item.url} className="flex items-center gap-1.5 px-2.5 text-sm"><item.icon className="h-3.5 w-3.5" />{item.title}</span>)}
      </div>
      <span ref={moreMeasureRef} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 flex items-center gap-1 px-2.5 text-sm opacity-0">{moreLabel}<ChevronDown className="h-3.5 w-3.5" /></span>
    </div>
  );
}

export function AppHeader() {
  const { user, isAuthenticated, logout, authSource } = useAuth();
  const site = useSite();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t, i18n } = useTranslation();
  const isChinese = i18n.language?.startsWith("zh");
  const isStandalone = useStandaloneMode();
  const dashboardLabel = isStandalone ? t("nav.dashboard") : t("nav.enterApp");
  const isChallenged = site.family === "challenged";
  const isCareCNC = site.id === "carecnc";
  const paidCare = site.features.paidCaregivers;
  const { data: profile } = useMyProfile();
  const publicNav = buildPublicNav({ site, t, isChinese });


  const findCaregivers = publicNav.find((item) => item.url === "/search-caregiver" || item.url === "/search");
  const companionNav = publicNav.filter((item) => item.url === "/search-local-caregiver" || item.url === "/search-remote-caregiver");
  const careTeams = publicNav.find((item) => item.url === "/care-circle");
  const aiCompanion = publicNav.find((item) => item.url === "/ai-companion");
  const howItWorks = publicNav.find((item) => item.url === "/how-it-works");
  const helpCenter = publicNav.find((item) => item.url === "/help");
  const resourceNav = publicNav.filter((item) => item.group === "resources" && item.url !== "/how-it-works" && item.url !== "/help");
  const careTeamMenu: NavItem[] = careTeams ? [
    { ...careTeams, title: t("nav.findCareTeams") },
    { ...careTeams, title: t("nav.createCareTeam"), url: "/care-circle?create=1" },
  ] : [];
  const mobilePrimaryNav = [
    ...(findCaregivers ? (companionNav.length > 0 ? companionNav : [findCaregivers]) : []),
    ...careTeamMenu,
    ...(aiCompanion ? [aiCompanion] : []),
    ...(howItWorks ? [howItWorks] : []),
    ...(helpCenter ? [helpCenter] : []),
  ];
  const menuLabel = isChinese ? "功能" : "Menu";
  const resourcesLabel = t("nav.resources");
  const currentUrl = `${location.pathname}${location.search}`;
  const isNavActive = (url: string) =>
    url.includes("?")
      ? currentUrl === url
      : location.pathname === url || location.pathname.startsWith(`${url}/`);

  // Never put an email address in the header — it is on screen all day and in
  // every screenshot. Name first, then username, then a neutral label.
  const displayName =
    user?.full_name || (user as any)?.username || (user as any)?.user_login || t("common.anonymous");
  const initials = displayName.charAt(0).toUpperCase();

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  // Mobile drawer is for visitors only: it lists the public pages and sign-in.
  // Once signed in, the bottom bar + avatar menu already cover everything, so
  // the extra drawer layer is dropped instead of duplicating those links.
  const mobileMenu = isAuthenticated ? null : (
    <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="min-h-11 min-w-11 xl:hidden shrink-0" aria-label={t("nav.browse")}>
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-72 p-0">
        <div className="p-4 border-b">
          <Link to="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2">
            <BrandMark size={40} showWordmark />
          </Link>
        </div>
        <nav className="p-4 space-y-1 overflow-y-auto max-h-[calc(100vh-6rem)]">
          {[{ label: menuLabel, items: mobilePrimaryNav }, { label: resourcesLabel, items: resourceNav }].map((section) => (
            <div key={section.label} className="pb-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-3">{section.label}</p>
              {section.items.map(item => (
                <Link
                  key={item.url}
                  to={item.url}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${isNavActive(item.url) ? "bg-accent text-accent-foreground font-medium" : "text-foreground hover:bg-accent/50"}`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </Link>
              ))}
            </div>
          ))}
          <div className="pt-4 mt-4 border-t space-y-2">
            <Button
              asChild
              variant="outline"
              className="w-full"
            >
              <Link to="/auth" onClick={() => setMobileOpen(false)}>
                {t("common.signIn")}
              </Link>
            </Button>
            <Button
              asChild
              variant="coral"
              className="w-full"
            >
              <Link to="/auth?mode=signup" onClick={() => setMobileOpen(false)}>
                {t("common.getStarted")}
              </Link>
            </Button>
          </div>
        </nav>
      </SheetContent>
    </Sheet>
  );





  return (
    <header className="sticky top-0 z-50 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
      <div className="flex h-[72px] w-full min-w-0 max-w-full items-center gap-2 px-4 sm:gap-3">
        {/* Keep the logo and primary navigation on the same left gutter on every route. */}
        <Link to={isAuthenticated ? "/dashboard" : "/"} className="flex shrink-0 items-center">
          <BrandMark size={42} showWordmark className="[&>span:last-child]:text-xl" />
          {site.showBetaLabel && (
            <span className="px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-coral bg-coral/10 border border-coral/30 rounded-full leading-tight">
              Beta
            </span>
          )}
        </Link>

        <nav className="ml-4 hidden min-w-0 flex-nowrap items-center gap-1 xl:flex" aria-label={isChinese ? "主导航" : "Main navigation"}>
          {isAuthenticated && (
            <Link to="/dashboard" className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-sm transition-colors ${isNavActive("/dashboard") ? "text-primary font-medium bg-accent/50" : "text-muted-foreground hover:text-foreground hover:bg-accent/50"}`}>
              {t("nav.dashboard")}
            </Link>
          )}
          {findCaregivers && (companionNav.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-10 shrink-0 gap-1 px-3 text-sm font-normal text-muted-foreground hover:text-foreground">
                  {findCaregivers.title}<ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="z-[60] w-64 border bg-card shadow-lg">
                {companionNav.map((item) => (
                  <DropdownMenuItem key={item.url} asChild>
                    <Link to={item.url} className="flex items-center gap-2"><item.icon className="h-4 w-4" />{item.title}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link to={findCaregivers.url} className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-sm ${isNavActive(findCaregivers.url) ? "bg-accent/50 font-medium text-primary" : "text-muted-foreground hover:text-foreground"}`}>{findCaregivers.title}</Link>
          ))}
          {careTeams && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className={`h-10 shrink-0 gap-1 px-3 text-sm font-normal ${isNavActive("/care-circle") ? "bg-accent/50 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                  {careTeams.title}<ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="z-[60] w-56 border bg-card shadow-lg">
                {careTeamMenu.map((item) => (
                  <DropdownMenuItem key={item.url} asChild>
                    <Link to={item.url} className="flex items-center gap-2"><item.icon className="h-4 w-4" />{item.title}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {[aiCompanion, howItWorks, helpCenter].filter((item): item is NavItem => Boolean(item)).map((item) => (
            <Link key={item.url} to={item.url} className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm transition-colors ${isNavActive(item.url) ? "text-primary font-medium bg-accent/50" : "text-muted-foreground hover:text-foreground hover:bg-accent/50"}`}>
              {item.title}
              {item.badge && <span className="rounded-full border border-coral/30 bg-coral/10 px-1 text-[9px] font-bold text-coral">{item.badge}</span>}
            </Link>
          ))}
        </nav>

        <div className="flex-1" />

        {/* Language switcher */}
        <LanguageSwitcher />

        {/* Auth section */}
        {isAuthenticated ? (
          <div className="flex items-center gap-1">

            <Button
              asChild
              variant="ghost"
              size="icon"
              className="relative min-h-11 min-w-11 shrink-0"
              title={isChinese ? "收件箱" : "Inbox"}
              aria-label={isChinese ? "收件箱" : "Inbox"}
            >
              <Link to="/inbox">
                <Bell className="h-5 w-5" />
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2 max-w-[18rem]" aria-label={displayName}>

                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover shrink-0" />
                  ) : (
                    <div aria-hidden="true" className="h-8 w-8 rounded-full bg-primary flex items-center justify-center shrink-0">
                      <span className="text-primary-foreground text-sm font-medium">{initials}</span>
                    </div>
                  )}
                  <span className="hidden md:inline text-sm font-medium truncate">{displayName}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 bg-card border shadow-lg z-[60]">
                <div className="px-3 py-2 border-b">
                  <p className="text-sm font-medium text-foreground truncate">{displayName}</p>
                  <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                </div>

                <DropdownMenuItem asChild>
                  <Link to="/dashboard">
                    <LayoutDashboard className="mr-2 h-4 w-4" /> {dashboardLabel}
                  </Link>
                </DropdownMenuItem>
                {paidCare && (
                  <DropdownMenuItem asChild>
                    <Link to="/bookings">
                      <CalendarDays className="mr-2 h-4 w-4" /> {t("nav.myBookings")}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/care-circle">
                    <Users className="mr-2 h-4 w-4" /> {isChallenged ? t("nav.united") : t(site.family === "challenged" ? "nav.careTeams" : "nav.careGroups")}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/find">
                    <MapPin className="mr-2 h-4 w-4" /> {isChallenged ? t("nav.find") : t("nav.gpsTracking")}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/inbox?tab=messages">
                    <MessageSquare className="mr-2 h-4 w-4" /> {t("nav.messages")}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {paidCare && (
                  <DropdownMenuItem asChild>
                    <Link to="/favorite-caregiver">
                      <Heart className="mr-2 h-4 w-4" /> {t("nav.favorites")}
                    </Link>
                  </DropdownMenuItem>
                )}
                {paidCare && (
                  <DropdownMenuItem asChild>
                    <Link to="/cart">
                      <ShoppingCart className="mr-2 h-4 w-4" /> {isChinese ? "购物车" : "Cart"}
                    </Link>
                  </DropdownMenuItem>
                )}
                {site.features.facilities && (
                  <DropdownMenuItem asChild>
                    <Link to="/facilities/new">
                      <Building2 className="mr-2 h-4 w-4" /> {isChinese ? "提交养老院" : "Submit Facility"}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/settings">
                    <Settings className="mr-2 h-4 w-4" /> {isChinese ? "设置" : "Settings"}
                  </Link>
                </DropdownMenuItem>
                {paidCare && (
                  <DropdownMenuItem asChild>
                    <Link to="/caregiver-setting?tab=settings">
                      <Briefcase className="mr-2 h-4 w-4" /> {profile?.is_care_provider ? (isChinese ? "护理者设置" : "Caregiver Settings") : (isChinese ? "成为护理者" : "Become Caregiver")}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/how-it-works">
                    <HelpCircle className="mr-2 h-4 w-4" /> {isChinese ? "帮助" : "Help"}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="text-destructive">
                  <LogOut className="mr-2 h-4 w-4" /> {t("common.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" className="hidden h-10 px-3 sm:inline-flex">
              <Link to="/auth">{t("common.signIn")}</Link>
            </Button>
            <Button asChild variant="coral" className="hidden h-10 shrink-0 px-4 shadow-xs sm:inline-flex sm:px-5">
              <Link to="/auth?mode=signup">{t("common.getStarted")}</Link>
            </Button>
          </div>
        )}

        {/* Mobile menu — last item on the right, standard mobile convention */}
        {mobileMenu}
      </div>
      {resourceNav.length > 0 && (
        <nav className="hidden h-12 w-full items-center gap-3 border-t px-4 xl:flex" aria-label={resourcesLabel}>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{resourcesLabel}:</span>
          <ResourceMenu items={resourceNav} isActive={isNavActive} moreLabel={t("nav.more")} />
        </nav>
      )}
    </header>
  );
}
