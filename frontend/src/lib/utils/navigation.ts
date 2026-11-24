import { UserRole, FinanceRole } from '@/types/user.types';

export function getRoleBasedRedirect(
  role?: UserRole | string | null, 
  financeRole?: FinanceRole | string | null,
  arRole?: FinanceRole | string | null,
  vendorRole?: FinanceRole | string | null
): string {
  // External customer users only access their external tickets portal
  if (role === UserRole.EXTERNAL_USER) {
    return '/external/tickets';
  }

  // All internal users have access to multiple modules (Field Service, Finance, Expenses).
  // The central module selector is the correct landing point.
  return '/module-select';
}

export function isRouteAccessible(
  route: string, 
  userRole?: UserRole | string | null, 
  financeRole?: FinanceRole | string | null,
  arRole?: FinanceRole | string | null,
  vendorRole?: FinanceRole | string | null
): boolean {
  // Public routes accessible to everyone
  // Including prefix checks using startsWith later
  const publicRoutes = ['/auth/login', '/auth/reset-password', '/auth/register', '/pin-access'];
  if (publicRoutes.includes(route) || route.startsWith('/auth/')) return true;

  // Normalize roles (handle string "undefined" from cookies)
  const normalizedUserRole = (userRole === 'undefined' || !userRole) ? null : userRole;
  const normalizedFinanceRole = (financeRole === 'undefined' || !financeRole) ? null : financeRole;
  const normalizedArRole = (arRole === 'undefined' || !arRole) ? null : arRole;
  const normalizedVendorRole = (vendorRole === 'undefined' || !vendorRole) ? null : vendorRole;

  // If no role at all is provided, only public routes are accessible
  if (!normalizedUserRole && !normalizedFinanceRole) return false;

  // System Administrator has full access to all authenticated routes
  if (normalizedUserRole === UserRole.ADMIN || normalizedUserRole === 'ADMIN') {
    return true;
  }

  // Common routes accessible to all authenticated users
  const commonAuthenticatedRoutes = [
    '/module-select',
    '/fsm',
    '/finance',
    '/pin-access',
    '/expenses',
    '/api/expenses',
    '/api/advances',
    '/api/expense-approvals',
    '/api/expense-reports',
    '/api/service-zones',
    '/api/service-persons',
    '/api/zone-users',
    '/api/users',
    '/api/expense-users'
  ];
  if (commonAuthenticatedRoutes.some(prefix => route.startsWith(prefix))) {
    // Specifically block FINANCE_APPROVER from AR routes
    if (normalizedFinanceRole === 'FINANCE_APPROVER' && route.startsWith('/finance/ar')) {
      return false;
    }
    
    // Explicit module access denial if role is explicitly null
    if (route.startsWith('/finance/ar') && arRole === null) {
      if (normalizedFinanceRole !== 'FINANCE_ADMIN') return false;
    }
    
    if (route.startsWith('/finance/bank-accounts') && vendorRole === null) {
      if (normalizedFinanceRole !== 'FINANCE_ADMIN') return false;
    }
    
    return true;
  }

  // Role-based route access
  const roleRoutes: Record<UserRole, string[]> = {
    [UserRole.ADMIN]: ['/admin', '/api/admin', '/admin/FSA', '/api/assets', '/api/customers', '/api/zone-users', '/api/tickets', '/api/offers', '/api/quote'],
    [UserRole.ZONE_MANAGER]: ['/zone-manager', '/api/zone-manager', '/zone', '/api/zone', '/api/tickets', '/api/offers', '/api/quote'],
    [UserRole.SERVICE_PERSON]: ['/service-person', '/api/service-person', '/api/tickets'],
    [UserRole.ZONE_USER]: ['/zone', '/api/zone', '/api/tickets', '/api/quote'],
    [UserRole.EXPERT_HELPDESK]: ['/expert', '/api/expert', '/api/tickets', '/api/offers', '/api/quote'],
    [UserRole.EXTERNAL_USER]: ['/external', '/api/external', '/api/tickets'],
  };

  // Get allowed routes for the user's role
  const allowedRoutes = roleRoutes[normalizedUserRole as UserRole] || [];

  // Check if the route starts with any of the allowed paths for the user's role
  return allowedRoutes.some(prefix => route.startsWith(prefix));
}

export function shouldRedirectToLogin(route: string): boolean {
  // Exact-match routes that are public
  const exactPublicRoutes = ['/pin-access'];
  if (exactPublicRoutes.includes(route) || route === '/') return false;

  // Prefix-match routes that are public (multi-segment paths)
  const prefixPublicRoutes = ['/auth/', '/_next/', '/favicon.ico', '/api/auth', '/pin-access/'];
  if (prefixPublicRoutes.some(prefix => route.startsWith(prefix))) return false;

  return true;
}
