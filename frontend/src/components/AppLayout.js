'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './AppLayout.module.css';
import {
  IconDashboard, IconExpenses, IconAdvances, IconApprovals, IconReports, IconUsers,
  IconPlus, IconLogout, IconChevronLeft, IconChevronRight,
  IconMenu, IconX, IconHome, IconRaydooLogo, IconChevronDown, IconGemLogo,
  IconColorDashboard, IconColorHome, IconColorExpenses, IconColorAdvances,
  IconColorApprovals, IconColorReports, IconColorUsers, IconColorPlus
} from './icons';

export default function AppLayout({ children }) {
  const { user, logout, isAuthenticated, isLoading } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [welcomeToast, setWelcomeToast] = useState(null);
  const [isToastExiting, setIsToastExiting] = useState(false);
  const toastTimeoutRef = useRef(null);
  const userMenuRef = useRef(null);
  
  const router = useRouter();
  const pathname = usePathname();

  // Smooth dismiss handler
  const closeToast = useCallback(() => {
    setIsToastExiting(true);
    setTimeout(() => {
      setWelcomeToast(null);
      setIsToastExiting(false);
    }, 320);
  }, []);

  // Show Welcome Toast once after login and guarantee auto-dismiss
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const msg = sessionStorage.getItem('raydoo_welcome_msg');
        if (msg) {
          sessionStorage.removeItem('raydoo_welcome_msg');
          
          // Read cached user role safely
          let roleName = 'User';
          try {
            const rawUser = localStorage.getItem('raydoo_user');
            if (rawUser) {
              const parsed = JSON.parse(rawUser);
              if (parsed?.role) roleName = parsed.role.replace('_', ' ');
            }
          } catch (e) {}

          setWelcomeToast({
            title: msg,
            subtitle: `Signed in as ${roleName} • Session active`,
          });
          setIsToastExiting(false);

          if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
          toastTimeoutRef.current = setTimeout(() => {
            closeToast();
          }, 3200);
        }
      } catch (e) {}
    }
  }, [closeToast]);

  // Guard protected routes (Kardexremstar pattern)
  useEffect(() => {
    if (!isLoading && !isAuthenticated && pathname !== '/') {
      router.push(`/?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  useEffect(() => {
    try {
      const savedCollapsed = localStorage.getItem('raydoo_sidebar_collapsed');
      if (savedCollapsed === 'true') setCollapsed(true);
    } catch (e) {}
  }, [isAuthenticated]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleLogout = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setShowUserMenu(false);
    await logout();
  };


  // Close mobile drawer when pathname changes
  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [pathname]);

  const toggleSidebar = () => {
    const nextState = !collapsed;
    setCollapsed(nextState);
    try {
      localStorage.setItem('raydoo_sidebar_collapsed', String(nextState));
    } catch (e) {}
  };

  // Define navigation items based on role with vibrant signature colors and original icons
  const getNavItems = () => {
    if (user?.role === 'ADMIN') {
      return [
        { href: '/expenses', label: 'Dashboard', icon: IconColorDashboard, colorKey: 'blue', desc: 'System overview' },
        { href: '/expenses/claims', label: 'Expenses', icon: IconColorExpenses, colorKey: 'purple', desc: 'All expense claims' },
        { href: '/expenses/advances', label: 'Advances', icon: IconColorAdvances, colorKey: 'teal', desc: 'Cash advance requests' },
        { href: '/expenses/approvals', label: 'Approvals Review', icon: IconColorApprovals, colorKey: 'amber', desc: 'Audit & decision hub' },
        { href: '/expenses/users', label: 'User Directory', icon: IconColorUsers, colorKey: 'rose', desc: 'Manage team & roles' },
        { href: '/expenses/reports', label: 'Monthly Reports', icon: IconColorReports, colorKey: 'indigo', desc: 'Monthly consolidation' },
        { href: '/expenses/reports/poso', label: 'PO / SO Costing', icon: IconColorExpenses, colorKey: 'amber', desc: 'Order & project spend' },
      ];
    }
    if (user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER') {
      return [
        { href: '/expenses', label: 'Dashboard', icon: IconColorDashboard, colorKey: 'blue', desc: 'Overview & status' },
        { href: '/expenses/claims', label: 'Team Expenses', icon: IconColorExpenses, colorKey: 'purple', desc: 'View & import claims' },
        { href: '/expenses/advances', label: 'Advances', icon: IconColorAdvances, colorKey: 'teal', desc: 'Team advance requests' },
        { href: '/expenses/approvals', label: 'Pending Approvals', icon: IconColorApprovals, colorKey: 'amber', desc: 'Review team claims' },
        { href: '/expenses/reports', label: 'Monthly Reports', icon: IconColorReports, colorKey: 'indigo', desc: 'Monthly consolidation' },
        { href: '/expenses/reports/poso', label: 'PO / SO Costing', icon: IconColorExpenses, colorKey: 'amber', desc: 'Order & project spend' },
      ];
    }
    // Default: SERVICE_PERSON
    return [
      { href: '/expenses', label: 'Dashboard', icon: IconColorHome, colorKey: 'blue', desc: 'Claims summary' },
      { href: '/expenses/claims', label: 'My Expenses', icon: IconColorExpenses, colorKey: 'purple', desc: 'Track & view claims' },
      { href: '/expenses/advances', label: 'My Advances', icon: IconColorAdvances, colorKey: 'teal', desc: 'Cash advance requests' },
      { href: '/expenses/reports', label: 'Monthly Reports', icon: IconColorReports, colorKey: 'indigo', desc: 'Monthly expense report' },
      { href: '/expenses/reports/poso', label: 'PO / SO Costing', icon: IconColorExpenses, colorKey: 'amber', desc: 'Order & project spend' },
    ];
  };

  // Bottom navigation items for mobile
  const getBottomNavItems = () => {
    if (user?.role === 'ADMIN' || user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER') {
      return [
        { href: '/expenses', label: 'Dashboard', icon: IconColorDashboard, colorKey: 'blue' },
        { href: '/expenses/claims', label: 'Expenses', icon: IconColorExpenses, colorKey: 'purple' },
        { href: '/expenses/advances', label: 'Advances', icon: IconColorAdvances, colorKey: 'teal' },
        { href: '/expenses/approvals', label: 'Approvals', icon: IconColorApprovals, colorKey: 'amber' },
      ];
    }
    return [
      { href: '/expenses', label: 'Home', icon: IconColorHome, colorKey: 'blue' },
      { href: '/expenses/claims', label: 'Expenses', icon: IconColorExpenses, colorKey: 'purple' },
      { href: '/expenses/advances', label: 'Advances', icon: IconColorAdvances, colorKey: 'teal' },
      { href: '/expenses/new', label: 'New', icon: IconColorPlus, colorKey: 'indigo' },
    ];
  };

  const navItems = getNavItems();
  const bottomNavItems = getBottomNavItems();

  // Determine current page title
  const getPageInfo = () => {
    if (pathname === '/expenses' || pathname.startsWith('/dashboard')) return { title: 'Dashboard', sub: 'Overview and quick actions' };
    if (pathname.startsWith('/expenses/new')) return { title: 'New Expense', sub: 'Submit a new reimbursement claim' };
    if (pathname.startsWith('/expenses/claims')) return { title: 'My Expenses', sub: 'History and claim status' };
    if (pathname.startsWith('/expenses/advances/new')) return { title: 'New Advance', sub: 'Request a cash advance' };
    if (pathname.startsWith('/expenses/advances/')) return { title: 'Advance Details', sub: 'View advance request status' };
    if (pathname.startsWith('/expenses/advances')) return { title: 'Advances', sub: 'Cash advance requests & status' };
    if (pathname.startsWith('/expenses/approvals')) return { title: 'Approvals', sub: 'Review pending expense & advance requests' };
    if (pathname.startsWith('/expenses/reports/poso')) return { title: 'PO / SO Costing', sub: 'Order & project-wise expense intelligence' };
    if (pathname.startsWith('/expenses/reports')) return { title: 'Monthly Reports', sub: 'Monthly consolidation, settlements & export' };
    if (pathname.startsWith('/expenses/users')) return { title: 'User Management', sub: 'Service engineers and lead directory' };
    return { title: 'Kardex Expense', sub: 'Management Portal' };
  };

  const pageInfo = getPageInfo();
  const userInitial = user?.name?.charAt(0)?.toUpperCase() || 'U';
  const roleDisplay = user?.role ? user.role.replace('_', ' ') : 'USER';

  const isNavActive = (href) => {
    const current = pathname?.replace(/\/$/, '') || '/';
    const target = href.replace(/\/$/, '') || '/';

    if (current === target) return true;
    if (target === '/expenses') return current === '/expenses';

    // Prevent /expenses/claims from matching when on /expenses/new or its subpages
    if (target === '/expenses/claims' && current.startsWith('/expenses/new')) {
      return false;
    }

    // Prevent /expenses/reports (Monthly Reports) from matching when on /expenses/reports/poso
    if (target === '/expenses/reports' && current.startsWith('/expenses/reports/poso')) {
      return false;
    }

    return current.startsWith(target + '/');
  };

  return (
    <div className={styles.layoutWrapper}>
      {/* Welcome Toast Notification */}
      {welcomeToast && (
        <div className={`${styles.welcomeToast} ${isToastExiting ? styles.welcomeToastExiting : ''}`}>
          <div className={styles.welcomeToastIcon}>✓</div>
          <div className={styles.welcomeToastBody}>
            <div className={styles.welcomeToastTitle}>{welcomeToast.title}</div>
            <div className={styles.welcomeToastSub}>{welcomeToast.subtitle}</div>
          </div>
          <button
            type="button"
            className={styles.welcomeToastClose}
            onClick={closeToast}
            aria-label="Close notification"
          >
            ✕
          </button>
          <div className={styles.toastProgressBar} />
        </div>
      )}

      {/* ================= DESKTOP SIDEBAR ================= */}
      <aside className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ''}`}>
        {/* Brand Header */}
        <div className={styles.sidebarHeader}>
          <div className={styles.brand} onClick={() => router.push('/expenses')}>
            <div className={styles.brandLogo}>
              <IconGemLogo size={26} />
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>Kardex Expense</span>
              <span className={styles.brandTag}>Management Portal</span>
            </div>
          </div>
          {!collapsed && (
            <button
              className={styles.collapseToggle}
              onClick={(e) => { e.stopPropagation(); toggleSidebar(); }}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <IconChevronLeft size={14} />
            </button>
          )}
          {collapsed && (
            <button
              className={styles.collapseToggle}
              onClick={(e) => { e.stopPropagation(); toggleSidebar(); }}
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <IconChevronRight size={14} />
            </button>
          )}
        </div>

        {/* Back to Kardex Workspaces */}
        <div style={{ padding: '4px 16px 8px 16px' }}>
          <button
            type="button"
            onClick={() => router.push('/module-select')}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-start',
              gap: '8px',
              padding: '6px 10px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              color: 'rgba(255, 255, 255, 0.75)',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              transition: 'all 0.2s',
            }}
            title="Return to Kardex Module Selector"
          >
            <span>←</span> {!collapsed && <span>Back to Modules</span>}
          </button>
        </div>

        {/* Role Badge Section — always rendered, CSS transitions handle visibility */}
        <div className={styles.roleSection}>
          <span className={styles.roleBadge}>
            <span className={styles.roleDot} />
            {roleDisplay}
          </span>
        </div>

        {/* Navigation List */}
        <div className={styles.navSection}>
          <span className={styles.sectionHeading}>Navigation</span>
          {navItems.map((item) => {
            const active = isNavActive(item.href);
            const NavIcon = item.icon;
            return (
              <button
                key={item.href}
                className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                onClick={() => router.push(item.href)}
                title={collapsed ? item.label : undefined}
              >
                <span className={`${styles.navIcon} ${styles['navIcon_' + (item.colorKey || 'blue')]}`}>
                  <NavIcon size={20} />
                </span>
                <span className={styles.navLabel}>{item.label}</span>
                {item.badge && <span className={styles.navBadge}>{item.badge}</span>}
              </button>
            );
          })}
        </div>

        {/* Sidebar Footer / User Profile */}
        <div className={styles.sidebarFooter}>
          <div className={styles.userCard} title={collapsed ? (user?.name || 'User') : undefined}>
            <div className={styles.userAvatar}>{userInitial}</div>
            <div className={styles.userDetails}>
              <span className={styles.userName}>{user?.name || 'User'}</span>
              <span className={styles.userRole}>{user?.email || roleDisplay}</span>
            </div>
          </div>
          <button className={styles.logoutBtn} onClick={logout}>
            <IconLogout size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* ================= TOPBAR ================= */}
      <header className={`${styles.topbar} ${collapsed ? styles.topbarCollapsed : ''}`}>
        <div className={styles.topbarInner}>
          <div className={styles.topbarLeft}>
            {/* Mobile Hamburger */}
            <button
              className={styles.hamburgerBtn}
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <IconMenu size={20} />
            </button>

            {/* Mobile Brand Logo */}
            <div className={styles.mobileBrand} onClick={() => router.push('/dashboard')}>
              <div className={styles.mobileBrandLogo}>
                <IconRaydooLogo size={18} />
              </div>
              <span className={styles.mobileBrandName}>Kardex Expense</span>
            </div>

            {/* Desktop Breadcrumb / Title */}
            <div className={`${styles.breadcrumb} ${styles.hideMobile}`}>
              <div>
                <span className={styles.pageTitle}>{pageInfo.title}</span>
                <span className={styles.pageSub} style={{ display: 'block' }}>
                  {pageInfo.sub}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.topbarRight}>
            {/* Quick Action Buttons (Desktop Only) */}
            {user?.role === 'SERVICE_PERSON' && (
              <div className={`${styles.headerActions} ${styles.hideMobile}`}>
                <button
                  type="button"
                  className={styles.headerBtnAdvance}
                  onClick={() => router.push('/advances/new')}
                  title="New Advance Request"
                >
                  <IconAdvances size={13} />
                  <span className={styles.headerBtnText}>Advance</span>
                </button>
                <button
                  type="button"
                  className={styles.headerBtnExpense}
                  onClick={() => router.push('/expenses/new')}
                  title="New Expense Claim"
                >
                  <IconExpenses size={13} />
                  <span className={styles.headerBtnText}>Expense</span>
                </button>
              </div>
            )}

            {/* User Profile Menu with Interactive Sign Out Dropdown */}
            <div ref={userMenuRef} className={styles.userMenuWrapper}>
              <button
                type="button"
                className={`${styles.userBtn} ${showUserMenu ? styles.userBtnActive : ''}`}
                onClick={() => setShowUserMenu((prev) => !prev)}
                title="Account Menu"
                aria-expanded={showUserMenu}
              >
                <div className={styles.topAvatar}>{userInitial}</div>
                <div className={`${styles.topUserInfo} ${styles.hideMobile}`}>
                  <span className={styles.topUserName}>
                    {user?.name || 'Account'}
                  </span>
                  <span className={styles.topUserRole}>
                    {roleDisplay}
                  </span>
                </div>
                <IconChevronDown
                  size={14}
                  className={`${styles.topChevron} ${showUserMenu ? styles.topChevronRotated : ''} ${styles.hideMobile}`}
                />
              </button>

              {showUserMenu && (
                <div className={styles.userDropdown}>
                  <div className={styles.dropdownHeader}>
                    <div className={styles.dropdownAvatarRow}>
                      <div className={styles.dropdownAvatar}>{userInitial}</div>
                      <div className={styles.dropdownUserMeta}>
                        <strong className={styles.dropdownUserName}>{user?.name || 'User'}</strong>
                        <span className={styles.dropdownUserEmail}>{user?.email || '—'}</span>
                      </div>
                    </div>
                    <div className={styles.dropdownRoleTag}>
                      <span className={styles.roleTagDot} />
                      {roleDisplay}
                    </div>
                  </div>

                  <div className={styles.dropdownActionsSection}>
                    <button
                      type="button"
                      className={styles.dropdownLogoutBtn}
                      onClick={handleLogout}
                    >
                      <IconLogout size={16} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ================= MOBILE SLIDE-OUT DRAWER ================= */}
      <div
        className={`${styles.drawerBackdrop} ${mobileDrawerOpen ? styles.drawerBackdropVisible : ''}`}
        onClick={() => setMobileDrawerOpen(false)}
      />
      <div className={`${styles.mobileDrawer} ${mobileDrawerOpen ? styles.mobileDrawerOpen : ''}`}>
        <div className={styles.drawerHeader}>
          <div className={styles.brand} onClick={() => { router.push('/dashboard'); setMobileDrawerOpen(false); }}>
            <div className={styles.brandLogo}><IconRaydooLogo size={20} /></div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>Kardex Expense</span>
              <span className={styles.brandTag}>Management Portal</span>
            </div>
          </div>
          <button
            className={styles.drawerCloseBtn}
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close drawer"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.roleSection}>
          <span className={styles.roleBadge}><span className={styles.roleDot} /> {roleDisplay}</span>
        </div>

        {user?.role === 'SERVICE_PERSON' && (
          <div className={styles.drawerQuickActions}>
            <button
              type="button"
              className={styles.headerBtnAdvance}
              onClick={() => { router.push('/advances/new'); setMobileDrawerOpen(false); }}
            >
              <IconPlus size={13} />
              <span>Advance</span>
            </button>
            <button
              type="button"
              className={styles.headerBtnExpense}
              onClick={() => { router.push('/expenses/new'); setMobileDrawerOpen(false); }}
            >
              <IconPlus size={13} />
              <span>Expense</span>
            </button>
          </div>
        )}

        <div className={styles.drawerContent}>
          <span className={styles.sectionHeading}>Menu</span>
          {navItems.map((item) => {
            const active = isNavActive(item.href);
            const NavIcon = item.icon;
            return (
              <button
                key={item.href}
                className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
                onClick={() => {
                  router.push(item.href);
                  setMobileDrawerOpen(false);
                }}
              >
                <span className={`${styles.navIcon} ${styles['navIcon_' + (item.colorKey || 'blue')]}`}>
                  <NavIcon size={20} />
                </span>
                <span className={styles.navLabel}>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.sidebarFooter}>
          <div className={styles.userCard}>
            <div className={styles.userAvatar}>{userInitial}</div>
            <div className={styles.userDetails}>
              <span className={styles.userName}>{user?.name}</span>
              <span className={styles.userRole}>{user?.email}</span>
            </div>
          </div>
          <button className={styles.logoutBtn} onClick={logout}>
            <IconLogout size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* ================= MAIN CONTENT ================= */}
      <main className={`${styles.mainContent} ${collapsed ? styles.mainContentCollapsed : ''}`}>
        {children}
      </main>

      {/* ================= MOBILE BOTTOM BAR ================= */}
      {!pathname?.startsWith('/expenses/new') && !pathname?.startsWith('/advances/new') && (
        <nav className={styles.bottomBar}>
          {bottomNavItems.map((item) => {
            const NavIcon = item.icon;
            const active = isNavActive(item.href);
            return (
              <button
                key={item.href}
                className={`${styles.tabBtn} ${active ? styles.tabActive : ''}`}
                onClick={() => router.push(item.href)}
              >
                <span className={`${styles.tabIcon} ${active ? styles['tabIcon_' + (item.colorKey || 'blue')] : ''}`}>
                  <NavIcon size={20} />
                </span>
                <span className={styles.tabLabel}>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
