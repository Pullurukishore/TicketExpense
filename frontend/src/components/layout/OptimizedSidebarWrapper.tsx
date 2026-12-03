"use client";

import * as React from "react";
import { UserRole } from "@/types/user.types";
import { Sidebar } from "./Sidebar";

interface OptimizedSidebarWrapperProps {
  userRole?: UserRole;
  collapsed?: boolean;
  setCollapsed?: (collapsed: boolean) => void;
  onClose?: () => void;
  className?: string;
}

// Lazy load the Sidebar component to reduce initial bundle size
const LazySidebar = React.lazy(() => 
  import('./Sidebar').then(module => ({ 
    default: module.Sidebar 
  }))
);

export function OptimizedSidebarWrapper(props: OptimizedSidebarWrapperProps) {
  return (
    <React.Suspense 
      fallback={
        <div className="w-[216px] h-screen bg-white border-r border-[#92A2A5] animate-pulse">
          <div className="h-14 border-b border-[#92A2A5]" />
          <div className="p-3 space-y-2">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-8 bg-[#AEBFC3]/20 rounded-lg" />
            ))}
          </div>
        </div>
      }
    >
      <LazySidebar {...props} />
    </React.Suspense>
  );
}
