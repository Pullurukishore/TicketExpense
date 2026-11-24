'use client';

import React from 'react';
import { useAuth as useTicketAuth } from '@/contexts/AuthContext';

export function useAuth() {
  try {
    const auth = useTicketAuth();
    const token =
      auth?.accessToken ||
      (typeof window !== 'undefined'
        ? localStorage.getItem('token') ||
          localStorage.getItem('accessToken') ||
          localStorage.getItem('raydoo_token')
        : null);

    return {
      user: auth?.user || null,
      token,
      isLoading: auth?.isLoading ?? false,
      isAuthenticated: auth?.isAuthenticated ?? !!auth?.user,
      logout: auth?.logout || (async () => {}),
      login: auth?.login,
    };
  } catch (e) {
    // Resilient fallback to prevent ever throwing an unhandled exception
    let token = null;
    let user = null;

    if (typeof window !== 'undefined') {
      token =
        localStorage.getItem('token') ||
        localStorage.getItem('accessToken') ||
        localStorage.getItem('raydoo_token');

      try {
        const storedUser = localStorage.getItem('user');
        if (storedUser) user = JSON.parse(storedUser);
      } catch (err) {}
    }

    return {
      user,
      token,
      isLoading: false,
      isAuthenticated: !!token,
      logout: async () => {},
      login: async () => {},
    };
  }
}

export function AuthProvider({ children }) {
  return <>{children}</>;
}

export function getRoleBasedRedirect(role) {
  return '/expenses';
}
