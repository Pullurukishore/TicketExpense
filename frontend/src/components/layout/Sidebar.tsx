"use client";

import * as React from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { UserRole } from "@/types/user.types";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NavItemSkeleton } from "@/components/ui/NavigationLoading";
import { preloadRoute } from "@/lib/browser";
import { useAuth } from "@/contexts/AuthContext";
import {
  ChevronLeft,
  ChevronDown,
  LogOut,
  ChevronRight,
  X,
  RefreshCw,
} from "lucide-react";
import { getNavigationForRoleAndSubModule, type NavItem, type SubModule } from "./navigationConfig";

// Constants
const MOBILE_BREAKPOINT = 1024;

interface SidebarProps extends React.HTMLAttributes<HTMLDivElement> {
  userRole?: UserRole;
  collapsed?: boolean;
  setCollapsed?: (collapsed: boolean) => void;
  onClose?: () => void;
}

// Helper to determine if a navigation item is currently active
function isNavItemActive(itemHref: string, pathname: string | null, allHrefs: string[]): boolean {
  if (!pathname) return false;
  
  const cleanItemHref = itemHref.split('?')[0];
  const cleanPathname = pathname.split('?')[0];

  // Exact match
  if (cleanPathname === cleanItemHref) return true;

  // Dashboard routes should only match exactly
  if (cleanItemHref.endsWith('/dashboard')) return false;

  const matchesSubroute = (parent: string, path: string) => {
    return path.startsWith(parent + '/') || path.startsWith(parent + '-');
  };

  // Check if pathname is a subroute of itemHref (e.g. /admin/contracts/123 or /admin/contracts/detailed-import)
  if (matchesSubroute(cleanItemHref, cleanPathname)) {
    // If another nav item has a more specific / longer match, this item is NOT active
    const hasMoreSpecificMatch = allHrefs.some(otherHref => {
      if (otherHref === cleanItemHref) return false;
      if (otherHref.length <= cleanItemHref.length) return false;
      return cleanPathname === otherHref || matchesSubroute(otherHref, cleanPathname);
    });
    return !hasMoreSpecificMatch;
  }

  return false;
}

// Memoized Nav Item Component - using CSS transitions instead of framer-motion
const MemoizedNavItem = React.memo(({ 
  item, 
  pathname, 
  allHrefs,
  collapsed, 
  isMobile, 
  level = 0,
  onItemClick,
  onSectionToggle,
  expandedSections 
}: {
  item: NavItem;
  pathname: string | null;
  allHrefs: string[];
  collapsed: boolean;
  isMobile: boolean;
  level?: number;
  onItemClick: (e: React.MouseEvent, item: NavItem) => void;
  onSectionToggle: (href: string) => void;
  expandedSections: Record<string, boolean>;
}) => {
  const isActive = React.useMemo(
    () => isNavItemActive(item.href, pathname, allHrefs),
    [item.href, pathname, allHrefs]
  );
  const hasChildren = item.children && item.children.length > 0;
  const isExpanded = expandedSections[item.href] ?? false;
  const Icon = item.icon;

  if (item.disabled) {
    return null;
  }

  return (
    <div className={cn("relative")}>
      <div className={cn("relative", {
        "mb-1": hasChildren && isExpanded
      })}>
        <button
          onClick={(e) => hasChildren ? onSectionToggle(item.href) : onItemClick(e, item)}
          onMouseEnter={() => !isMobile && preloadRoute(item.href)}
          aria-current={isActive && !hasChildren ? 'page' : undefined}
          aria-expanded={hasChildren ? isExpanded : undefined}
          aria-label={item.title}
          className={cn(
            "group relative flex items-center rounded-lg w-full focus:outline-none focus:ring-2 focus:ring-[#6F8A9D]/50 focus:ring-offset-1 focus:ring-offset-transparent",
            "transition-all duration-200 ease-out hover:translate-x-[2px] active:scale-[0.98]",
            isMobile ? "px-2.5 py-2.5 text-sm font-medium min-h-[44px]" : "px-2 py-1.5 text-[13px] font-medium",
            isActive && !hasChildren
              ? "bg-gradient-to-r from-[#6F8A9D] via-[#6F8A9D] to-[#96AEC2] text-white shadow-sm"
              : "text-[#4F5B5F] hover:text-white hover:bg-gradient-to-r hover:from-[#E17F70] hover:to-[#CE9F6B] hover:shadow-sm",
            isMobile ? "touch-manipulation" : ""
          )}
          title={collapsed && !isMobile ? item.title : undefined}
        >
          {/* Active indicator line */}
          {!hasChildren && isActive && (
            <div
              className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-white/90 shadow-sm transition-all duration-200"
            />
          )}
          
          {/* Icon container */}
          <div className={cn(
            "flex-shrink-0 rounded-lg transition-all duration-200 relative z-10 flex items-center justify-center",
            isMobile ? "h-8 w-8" : "h-7 w-7",
            isActive && !hasChildren
              ? "bg-white/20 shadow-inner"
              : cn(item.iconBgColor, "group-hover:bg-white/20")
          )}>
            <Icon
              className={cn(
                "transition-all duration-200",
                isMobile ? "h-4 w-4" : "h-3.5 w-3.5",
                isActive && !hasChildren
                  ? "text-white"
                  : cn(item.iconColor, "group-hover:text-white")
              )}
            />
          </div>
          
          {(!collapsed || isMobile) && (
            <span className={cn(
              "flex flex-1 items-center justify-between relative z-10 min-w-0",
              isMobile ? "ml-2.5" : "ml-2"
            )}>
              <span className={cn(
                "truncate font-semibold text-left tracking-tight",
                isMobile ? "text-sm" : "text-[13px]"
              )}>
                {item.title}
              </span>
              
              {hasChildren && (
                <span
                  className={cn(
                    "ml-1.5 transition-transform duration-200 flex-shrink-0",
                    isExpanded ? "rotate-180" : "rotate-0"
                  )}
                >
                  <ChevronDown className={cn(
                    "h-3.5 w-3.5 transition-colors",
                    isActive ? "text-white/70" : "text-[#757777]"
                  )} />
                </span>
              )}
              
              {item.badge && (
                <span className={cn(
                  "ml-1.5 rounded-full bg-gradient-to-r from-[#6F8A9D] to-[#96AEC2] font-bold text-white shadow-sm",
                  isMobile ? "px-2 py-0.5 text-xs" : "px-1.5 py-0.5 text-[10px]"
                )}>
                  {item.badge}
                </span>
              )}
            </span>
          )}
          
          {/* Tooltip when collapsed */}
          {collapsed && !isMobile && (
            <div className={cn(
              "pointer-events-none absolute left-full ml-2.5 whitespace-nowrap rounded-lg bg-[#546A7A] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl z-[100]",
              "opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
            )}>
              {item.title}
              <div className="absolute left-0 top-1/2 -translate-x-1 -translate-y-1/2 w-2 h-2 bg-[#546A7A] rotate-45" />
            </div>
          )}
        </button>
      </div>
      
      {/* Children items - using CSS transitions instead of AnimatePresence */}
      <div
        className={cn(
          "overflow-hidden transition-all duration-200",
          hasChildren && isExpanded ? "opacity-100 max-h-[1000px]" : "opacity-0 max-h-0",
          !isMobile && "ml-3 pl-2 border-l border-[#6F8A9D]/20"
        )}
      >
        {hasChildren && (
          <div className="pt-0.5 space-y-0.5">
            {item.children?.map((child) => (
              <MemoizedNavItem
                key={child.href}
                item={child}
                pathname={pathname}
                allHrefs={allHrefs}
                collapsed={collapsed}
                isMobile={isMobile}
                level={level + 1}
                onItemClick={onItemClick}
                onSectionToggle={onSectionToggle}
                expandedSections={expandedSections}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

MemoizedNavItem.displayName = 'MemoizedNavItem';

export function Sidebar({
  userRole,
  onClose,
  className,
  collapsed = false,
  setCollapsed,
}: SidebarProps): JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [isMobile, setIsMobile] = React.useState(false);
  const [subModule, setSubModule] = React.useState<SubModule>(null);

  React.useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    const checkMobile = () => {
      // Debounce resize event for better performance
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
      }, 100);
    };
    
    // Initial check (immediate)
    if (typeof window !== 'undefined') {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
      window.addEventListener('resize', checkMobile);
    }
    return () => {
      clearTimeout(timeoutId);
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', checkMobile);
      }
    };
  }, []);

  // No initial load delay needed



  // Read sub-module selection from localStorage (with storage event listener)
  // Use ref to avoid re-reading on every render
  const lastStoredSubModule = React.useRef<string | null>(null);
  
  React.useEffect(() => {
    const updateSubModule = () => {
      const stored = localStorage.getItem('selectedSubModule');
      // Only update state if value actually changed
      if (stored !== lastStoredSubModule.current) {
        lastStoredSubModule.current = stored;
        if (stored === 'tickets' || stored === 'offers' || stored === 'contracts') {
          setSubModule(stored);
        } else {
          setSubModule(null);
        }
      }
    };
    
    // Initial read
    updateSubModule();
    
    // Listen for storage changes (from other tabs or FSM select page)
    window.addEventListener('storage', updateSubModule);
    
    return () => window.removeEventListener('storage', updateSubModule);
  }, []);

  // Auto-detect module from URL path and sync localStorage
  React.useEffect(() => {
    if (!pathname) return;
    
    // Define which paths belong to which module
    const isContractPath = pathname.includes('/contracts');
    const isOfferPath = pathname.includes('/offers') || pathname.includes('/targets') || pathname.includes('/spare-parts') || pathname.includes('/forecast');
    const isTicketPath = (pathname.includes('/tickets') || pathname.includes('/service-person') || pathname.includes('/service-persons') || pathname.includes('/activity-scheduling') || pathname.includes('/attendance') || pathname.includes('/attendence') || pathname.includes('/dashboard')) && !isContractPath && !isOfferPath;
    
    const stored = localStorage.getItem('selectedSubModule');
    
    if (isContractPath) {
      if (stored !== 'contracts') {
        localStorage.setItem('selectedSubModule', 'contracts');
        setSubModule('contracts');
      } else {
        setSubModule('contracts');
      }
    } else if (isOfferPath) {
      if (stored !== 'offers') {
        localStorage.setItem('selectedSubModule', 'offers');
        setSubModule('offers');
      } else {
        setSubModule('offers');
      }
    } else if (isTicketPath) {
      if (stored !== 'tickets') {
        localStorage.setItem('selectedSubModule', 'tickets');
        setSubModule('tickets');
      } else {
        setSubModule('tickets');
      }
    } else {
      if (stored === 'tickets' || stored === 'offers' || stored === 'contracts') {
        setSubModule(stored as SubModule);
      }
    }
  }, [pathname]);

  const filteredNavItems = React.useMemo(() => {
    if (!userRole) return [];
    return getNavigationForRoleAndSubModule(userRole, subModule);
  }, [userRole, subModule]);

  const handleItemClick = React.useCallback((e: React.MouseEvent, item: NavItem) => {
    if (item.disabled) {
      e.preventDefault();
      return;
    }
    
    e.preventDefault();
    router.push(item.href);
    
    if (isMobile) {
      onClose?.();
    }
  }, [router, onClose, isMobile]);

  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({});

  const toggleSection = React.useCallback((href: string) => {
    setExpandedSections(prev => ({
      ...prev,
      [href]: !prev[href]
    }));
  }, []);

  const allHrefs = React.useMemo(() => {
    const hrefs: string[] = [];
    const extractHrefs = (items: NavItem[]) => {
      for (const it of items) {
        if (it.href) {
          hrefs.push(it.href.split('?')[0]);
        }
        if (it.children) {
          extractHrefs(it.children);
        }
      }
    };
    extractHrefs(filteredNavItems);
    return hrefs;
  }, [filteredNavItems]);

  const navItems = React.useMemo(() => (
    <div className="space-y-1">
      {filteredNavItems.map((item) => (
        <MemoizedNavItem
          key={item.href}
          item={item}
          pathname={pathname}
          allHrefs={allHrefs}
          collapsed={collapsed}
          isMobile={isMobile}
          onItemClick={handleItemClick}
          onSectionToggle={toggleSection}
          expandedSections={expandedSections}
        />
      ))}
    </div>
  ), [filteredNavItems, pathname, allHrefs, collapsed, isMobile, handleItemClick, toggleSection, expandedSections]);

  return (
    <div
      className={cn(
        "flex flex-col h-full",
        "bg-[#F4F7F9]",
        "border-r border-[#AEBFC3]/30",
        "shadow-sm",
        className
      )}
      role="navigation"
      aria-label="Primary"
    >
      {/* Top gradient accent bar - Kardex brand colors */}
      <div className="absolute top-0 left-0 right-0 h-[4px] bg-gradient-to-r from-[#96AEC2] via-[#6F8A9D] to-[#CE9F6B]">
        <div className="absolute inset-0 bg-gradient-to-r from-[#96AEC2] via-[#6F8A9D] to-[#CE9F6B] blur-sm opacity-50" />
      </div>
      
      {/* Background accents removed for 'Slate Tint' look */}

      {/* Header */}
      <div className={cn(
        "relative flex items-center justify-between border-b border-[#96AEC2]/15",
        "bg-[#F4F7F9]",
        isMobile ? "h-14 px-4" : "h-14 px-2.5"
      )}>
        <div suppressHydrationWarning className={cn("flex-1 flex items-center", collapsed && !isMobile ? "justify-center" : "justify-start pl-1")}>
          {(!collapsed || isMobile) && (
            <div className="flex items-center gap-2 transition-all duration-300">
              <div className="relative group">
                <Image 
                  src="/favicon-circle.svg" 
                  alt="Kardex Logo" 
                  width={30} 
                  height={30} 
                  className="relative rounded-lg shadow-sm"
                  priority
                />
                <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-gradient-to-br from-[#82A094] to-[#4F6A64] rounded-full border-2 border-white shadow-sm" />
              </div>
              <div className="flex items-center shrink-0">
                <Image 
                  src="/kardex-only.png" 
                  alt="Kardex" 
                  width={92} 
                  height={24} 
                  className="h-5 w-auto object-contain transition-transform duration-200"
                  priority
                />
              </div>
            </div>
          )}
          {collapsed && !isMobile && (
            <div className="relative group transition-all duration-300">
              <Image 
                src="/favicon-circle.svg" 
                alt="Kardex Logo" 
                width={28} 
                height={28} 
                className="relative rounded-lg shadow-sm"
                priority
              />
              <div className="absolute -bottom-0.5 -right-0.5 w-2 h-2 bg-gradient-to-br from-[#82A094] to-[#4F6A64] rounded-full border border-white shadow-sm" />
            </div>
          )}
        </div>

        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "rounded-lg transition-all duration-200 flex-shrink-0",
            "text-[#6F8A9D]/70 hover:text-[#546A7A]",
            "hover:bg-[#96AEC2]/15",
            "active:scale-95",
            isMobile ? "h-8 w-8" : collapsed ? "h-6 w-6 absolute right-0.5 top-1/2 -translate-y-1/2" : "h-7 w-7"
          )}
          onClick={() => isMobile ? onClose?.() : setCollapsed?.(!collapsed)}
        >
          {isMobile ? (
            <X className="h-4 w-4" />
          ) : collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>

      {/* Navigation Label */}
      {(!collapsed || isMobile) && (
        <div className={cn(
          "pt-2.5 pb-1",
          isMobile ? "px-4" : "px-3"
        )}>
          <p className="text-[9px] font-bold text-[#6F8A9D]/70 uppercase tracking-widest">
            Navigation
          </p>
        </div>
      )}

      {/* Navigation */}
      <ScrollArea className="flex-1 py-1">
        <div suppressHydrationWarning>
          {(!collapsed || isMobile) ? (
            <nav className={cn(
              "space-y-0.5",
              isMobile ? "px-3" : "px-2"
            )}>
              {navItems}
            </nav>
          ) : (
            /* Collapsed icons only */
            <nav className="px-1.5 py-1 space-y-1.5">
              {filteredNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = isNavItemActive(item.href, pathname, allHrefs);
                return (
                  <button
                    key={item.href}
                    onClick={(e) => handleItemClick(e, item)}
                    onMouseEnter={() => preloadRoute(item.href)}
                    className={cn(
                      "group relative flex items-center justify-center w-9 h-9 mx-auto rounded-lg transition-all duration-200",
                      "hover:scale-105 active:scale-95",
                      isActive
                        ? "bg-gradient-to-r from-[#6F8A9D] via-[#6F8A9D] to-[#96AEC2] text-white shadow-sm"
                        : cn(item.iconBgColor, "hover:bg-gradient-to-r hover:from-[#E17F70] hover:to-[#CE9F6B] hover:shadow-sm")
                    )}
                    title={item.title}
                  >
                    <Icon className={cn(
                      "h-4 w-4 transition-all",
                      isActive ? "text-white" : cn(item.iconColor, "group-hover:text-white")
                    )} />
                    
                    {/* Tooltip */}
                    <div className={cn(
                      "pointer-events-none absolute left-full ml-2.5 whitespace-nowrap rounded-lg bg-[#546A7A] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl z-[100]",
                      "opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
                    )}>
                      {item.title}
                      <div className="absolute left-0 top-1/2 -translate-x-1 -translate-y-1/2 w-2 h-2 bg-[#546A7A] rotate-45" />
                    </div>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </ScrollArea>

      {/* Bottom Footer Actions - Compact */}
      <div className={cn(
        "relative border-t border-[#96AEC2]/15 bg-[#F4F7F9] space-y-1",
        isMobile ? "px-3 py-2.5" : "px-2 py-2"
      )}>
        {user?.role !== 'EXTERNAL_USER' && (
          <button
            onClick={() => {
              if (typeof window !== 'undefined') {
                localStorage.removeItem('selectedModule');
                localStorage.removeItem('selectedSubModule');
              }
              router.push('/module-select');
            }}
            aria-label="Switch Module"
            className={cn(
              "group relative w-full flex items-center rounded-lg transition-all duration-200",
              "focus:outline-none focus:ring-2 focus:ring-[#6F8A9D]/50",
              "hover:bg-gradient-to-r hover:from-[#96AEC2]/15 hover:to-[#82A094]/15 text-[#4F5B5F] hover:text-[#546A7A]",
              isMobile ? "px-2.5 py-2 text-sm" : collapsed ? "justify-center py-1.5" : "px-2 py-1.5 text-[13px]"
            )}
          >
            <div className={cn(
              "flex-shrink-0 rounded-lg transition-all duration-200 flex items-center justify-center",
              "bg-[#96AEC2]/15 group-hover:bg-[#96AEC2]/25",
              isMobile ? "h-8 w-8" : "h-7 w-7"
            )}>
              <RefreshCw className={cn(
                "text-[#6F8A9D] group-hover:text-[#546A7A]",
                isMobile ? "h-4 w-4" : "h-3.5 w-3.5"
              )} />
            </div>
            {(!collapsed || isMobile) && (
              <span className={cn(
                "font-semibold tracking-tight truncate",
                isMobile ? "ml-2.5" : "ml-2"
              )}>Switch Module</span>
            )}
            
            {collapsed && !isMobile && (
              <div className={cn(
                "pointer-events-none absolute left-full ml-2.5 whitespace-nowrap rounded-lg bg-[#546A7A] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl z-[100]",
                "opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
              )}>
                Switch Module
                <div className="absolute left-0 top-1/2 -translate-x-1 -translate-y-1/2 w-2 h-2 bg-[#546A7A] rotate-45" />
              </div>
            )}
          </button>
        )}

        <button
          onClick={() => logout?.()}
          aria-label="Logout"
          className={cn(
            "group relative w-full flex items-center rounded-lg transition-all duration-200",
            "focus:outline-none focus:ring-2 focus:ring-[#E17F70]/50",
            "hover:bg-gradient-to-r hover:from-[#E17F70]/15 hover:to-[#EEC1BF]/15 text-[#4F5B5F] hover:text-[#9E3B47]",
            isMobile ? "px-2.5 py-2 text-sm" : collapsed ? "justify-center py-1.5" : "px-2 py-1.5 text-[13px]"
          )}
        >
          <div className={cn(
            "flex-shrink-0 rounded-lg transition-all duration-200 flex items-center justify-center",
            "bg-[#E17F70]/15 group-hover:bg-[#E17F70]/25",
            isMobile ? "h-8 w-8" : "h-7 w-7"
          )}>
            <LogOut className={cn(
              "text-[#E17F70] group-hover:text-[#9E3B47]",
              isMobile ? "h-4 w-4" : "h-3.5 w-3.5"
            )} />
          </div>
          {(!collapsed || isMobile) && (
            <span className={cn(
              "font-semibold tracking-tight truncate",
              isMobile ? "ml-2.5" : "ml-2"
            )}>Logout</span>
          )}
          
          {collapsed && !isMobile && (
            <div className={cn(
              "pointer-events-none absolute left-full ml-2.5 whitespace-nowrap rounded-lg bg-[#546A7A] px-2.5 py-1.5 text-xs font-semibold text-white shadow-xl z-[100]",
              "opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200"
            )}>
              Logout
              <div className="absolute left-0 top-1/2 -translate-x-1 -translate-y-1/2 w-2 h-2 bg-[#546A7A] rotate-45" />
            </div>
          )}
        </button>
      </div>
    </div>
  );
} 
