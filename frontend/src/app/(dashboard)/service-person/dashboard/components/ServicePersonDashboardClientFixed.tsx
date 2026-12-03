'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api/api-client';
import { expenseService } from '@/services/expense.service';
import { useLiveTicketTracking } from '@/hooks/useLiveTicketTracking';
import WorkExpenseLinker, { WorkExpenseContext } from '@/components/expenses/WorkExpenseLinker';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';

// Dynamic imports to reduce initial bundle size
const CleanAttendanceWidget = dynamic(() => import('@/components/attendance/CleanAttendanceWidget'), {
  loading: () => (
    <div className="bg-white rounded-3xl overflow-hidden shadow-xl border border-[#AEBFC3]/30">
      <div className="bg-gradient-to-br from-[#546A7A] via-[#6F8A9D] to-[#96AEC2] p-6 text-white">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-white/20 rounded-2xl animate-pulse"></div>
          <div className="space-y-2">
            <div className="h-6 w-32 bg-white/20 rounded animate-pulse"></div>
            <div className="h-4 w-24 bg-white/15 rounded animate-pulse"></div>
          </div>
        </div>
      </div>
      <div className="p-6">
        <div className="h-14 bg-[#AEBFC3]/20 rounded-xl animate-pulse"></div>
      </div>
    </div>
  ),
  ssr: false
});

const TicketStatusDialogWithLocation = dynamic(() => import('@/components/tickets/TicketStatusDialogWithLocation'), {
  loading: () => null,
  ssr: false
});

const ActivityLogger = dynamic(() => import('@/components/activity/ActivityLogger'), {
  loading: () => <div className="p-8 text-center animate-pulse text-[#AEBFC3]">Loading Activity Logger...</div>,
  ssr: false
});

const ActivityStatusManager = dynamic(() => import('@/components/activity/ActivityStatusManager'), {
  loading: () => null,
  ssr: false
});

const ServicePersonSchedules = dynamic(() => import('@/components/service-person/ServicePersonSchedules'), {
  loading: () => <div className="p-8 text-center animate-pulse text-[#AEBFC3]">Loading Schedules...</div>,
  ssr: false
});
import { LocationResult } from '@/services/LocationService';
import { 
  Calendar, 
  CheckCircle2, 
  Activity, 
  ChevronDown, 
  PlayCircle,
  CalendarCheck,
  RefreshCw,
  Briefcase,
  Bell,
  Navigation,
  Receipt,
  MapPin,
  AlertTriangle,
  ExternalLink,
  PauseCircle,
  Play,
  Ticket as TicketIcon,
} from 'lucide-react';

// Types
interface DashboardStats {
  activeActivities: number;
  pendingSchedules: number;
  acceptedSchedules: number;
  completedToday: number;
}

interface ActivityStage {
  id: number;
  stage: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  location?: string;
  notes?: string;
}

interface Activity {
  id: number;
  activityType: string;
  title: string;
  startTime: string;
  endTime?: string;
  location?: string;
  ticketId?: number;
  activityScheduleId?: number;
  expenseResolutionStatus?: string;
  expenseClaims?: Array<{ id: number; claimNumber?: string; totalAmount?: number; status?: string }>;
  ticket?: {
    id: number;
    ticketNumber?: number;
    poNumber?: string;
    title: string;
    status: string;
    priority: string;
  };
  ActivityStage?: ActivityStage[];
}

interface Ticket {
  id: number;
  ticketNumber?: number;
  poNumber?: string;
  title: string;
  status: string;
  priority: string;
  isLiveTrackingActive?: boolean;
  liveLocationUpdatedAt?: string;
  expenseResolutionStatus?: string;
  zone?: {
    id: number;
    name: string;
  };
  customer?: {
    id?: number;
    companyName: string;
    address?: string;
  };
  asset?: {
    id?: number;
    serialNo: string;
    model: string;
    location?: string;
  };
  _count?: {
    expenseClaims?: number;
  };
  createdAt: string;
  dueDate?: string;
}

interface ServicePersonDashboardClientProps {
  initialLocation?: LocationResult | null;
  initialAttendanceData?: any;
}

export default function ServicePersonDashboardClientFixed({ initialLocation, initialAttendanceData }: ServicePersonDashboardClientProps) {
  const { user } = useAuth();
  const router = useRouter();
  
  // Prevent horizontal scrolling on mobile
  useEffect(() => {
    document.body.style.overflowX = 'hidden';
    document.documentElement.style.overflowX = 'hidden';
    document.body.style.maxWidth = '100vw';
    document.documentElement.style.maxWidth = '100vw';
    
    return () => {
      document.body.style.overflowX = '';
      document.documentElement.style.overflowX = '';
      document.body.style.maxWidth = '';
      document.documentElement.style.maxWidth = '';
    };
  }, []);
  
  // State
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
    activeActivities: 0,
    pendingSchedules: 0,
    acceptedSchedules: 0,
    completedToday: 0,
  });
  const [activities, setActivities] = useState<Activity[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [attendanceStatus, setAttendanceStatus] = useState<any>(initialAttendanceData || null);
  const [isLoading, setIsLoading] = useState(!initialAttendanceData);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const hasLoadedRef = useRef<boolean>(Boolean(initialAttendanceData));
  const loadErrorShownRef = useRef<boolean>(false);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [linkerContext, setLinkerContext] = useState<WorkExpenseContext | null>(null);
  
  // Expanded sections state
  const [expandedSections, setExpandedSections] = useState({
    activities: false,
    createActivity: false,
    schedules: false,
  });

  // Fetch dashboard data
  const fetchDashboardData = useCallback(async () => {
    try {
      if (!hasLoadedRef.current) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      
      // Fetch all data in parallel
      const [activitiesResponse, schedulesResponse, attendanceResponse, ticketsResponse] = await Promise.allSettled([
        apiClient.get('/activities?limit=50&includeStages=true&includeTicket=true'),
        apiClient.get('/activity-schedule?status=PENDING,ACCEPTED'),
        apiClient.get('/attendance/status'),
        apiClient.get('/tickets?limit=25'),
      ]);

      // Handle activities response
      let activitiesData = [];
      if (activitiesResponse.status === 'fulfilled') {
        const responseData = activitiesResponse.value as any;
        if (responseData?.activities) {
          activitiesData = responseData.activities;
        } else if (Array.isArray(responseData)) {
          activitiesData = responseData;
        }
      }
      setActivities(activitiesData);

      // Handle schedules response
      let schedulesData: any[] = [];
      if (schedulesResponse.status === 'fulfilled') {
        const schedulesResponseData = schedulesResponse.value as any;
        if (schedulesResponseData?.data) {
          schedulesData = schedulesResponseData.data;
        } else if (Array.isArray(schedulesResponseData)) {
          schedulesData = schedulesResponseData;
        }
      }
      setSchedules(schedulesData);

      // Handle tickets response
      let ticketsData: Ticket[] = [];
      if (ticketsResponse.status === 'fulfilled') {
        const tData = ticketsResponse.value as any;
        if (Array.isArray(tData?.tickets)) {
          ticketsData = tData.tickets;
        } else if (Array.isArray(tData?.data)) {
          ticketsData = tData.data;
        } else if (Array.isArray(tData)) {
          ticketsData = tData;
        }
      }
      setTickets(ticketsData);

      // Handle attendance response
      if (attendanceResponse.status === 'fulfilled') {
        const attendanceData = attendanceResponse.value as any;
        setAttendanceStatus((prev: any) => {
          const newData = attendanceData ? JSON.parse(JSON.stringify(attendanceData)) : null;
          if (JSON.stringify(prev) !== JSON.stringify(newData)) {
            return newData;
          }
          return prev;
        });
      }

      // Calculate stats
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const activeActivities = activitiesData.filter((a: any) => !a.endTime).length;
      const completedToday = activitiesData.filter((a: any) => {
        if (!a.endTime) return false;
        const end = new Date(a.endTime);
        return end >= startOfToday && end <= endOfToday;
      }).length;
      
      // Count pending and accepted schedules
      const pendingSchedules = schedulesData.filter((s: any) => s.status === 'PENDING').length;
      const acceptedSchedules = schedulesData.filter((s: any) => s.status === 'ACCEPTED').length;

      setDashboardStats({
        activeActivities,
        pendingSchedules,
        acceptedSchedules,
        completedToday,
      });

    } catch (error) {
      if (!loadErrorShownRef.current) {
        toast.error('Failed to load dashboard data');
        loadErrorShownRef.current = true;
      }
    } finally {
      if (!hasLoadedRef.current) {
        setIsLoading(false);
        hasLoadedRef.current = true;
      } else {
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    const interval = setInterval(() => {
      fetchDashboardData();
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchDashboardData]);

  const handleActivityChange = useCallback(async () => {
    setTimeout(async () => {
      try {
        await fetchDashboardData();
      } catch (error) {}
    }, 1000);
  }, [fetchDashboardData]);

  const handleAttendanceChange = useCallback(async (newStatus?: any) => {
    if (newStatus) {
      setAttendanceStatus(newStatus);
    }
    await fetchDashboardData();
  }, [fetchDashboardData]);

  const handleStatusDialogClose = () => {
    setSelectedTicket(null);
    setShowStatusDialog(false);
  };

  const handleStatusUpdate = async () => {
    await fetchDashboardData();
  };

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  // Continuous live GPS updates for active onsite tickets
  const liveTracking = useLiveTicketTracking(
    tickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      title: t.title,
      status: t.status,
      isLiveTrackingActive: t.isLiveTrackingActive,
    })),
    Boolean(attendanceStatus?.isCheckedIn)
  );

  // Compute same-day / unresolved expense reminders across tickets and ended activities
  const pendingExpenseItems = useMemo(() => {
    const items: Array<{
      kind: 'ticket' | 'activity';
      id: number;
      title: string;
      subtitle: string;
      status: string;
      context: WorkExpenseContext;
    }> = [];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    tickets.forEach((t) => {
      const needsResolution =
        t.expenseResolutionStatus === 'REMIND_LATER' ||
        (['ONSITE_VISIT_RESOLVED', 'ONSITE_VISIT_COMPLETED', 'RESOLVED', 'CLOSED_PENDING'].includes(t.status) &&
          (!t.expenseResolutionStatus || t.expenseResolutionStatus === 'UNRESOLVED') &&
          !(t._count?.expenseClaims && t._count.expenseClaims > 0));

      if (needsResolution) {
        items.push({
          kind: 'ticket',
          id: t.id,
          title: `Ticket #${t.ticketNumber || t.id}: ${t.title}`,
          subtitle: t.customer?.companyName || 'Customer Ticket',
          status: t.expenseResolutionStatus || 'UNRESOLVED',
          context: {
            ticketId: t.id,
            ticketNo: String(t.ticketNumber || t.id),
            customerId: t.customer?.id,
            customerName: t.customer?.companyName,
            assetId: t.asset?.id,
            machineNo: t.asset?.serialNo,
            poSoNo: t.poNumber,
            zone: t.zone?.name,
            location: t.customer?.address || t.asset?.location,
            toLocation: t.customer?.address || t.asset?.location,
            purpose: 'Breakdown Maintenance',
          },
        });
      }
    });

    activities.forEach((a) => {
      if (!a.endTime) return;
      if (['WORK_FROM_HOME', 'BREAK', 'OTHER'].includes(a.activityType) && !a.ticketId) return;
      const endedAt = new Date(a.endTime);
      const isToday = endedAt >= startOfToday;
      const hasClaim = Array.isArray(a.expenseClaims) && a.expenseClaims.length > 0;
      const isPendingResolution =
        a.expenseResolutionStatus === 'REMIND_LATER' ||
        (isToday && (!a.expenseResolutionStatus || a.expenseResolutionStatus === 'UNRESOLVED') && !hasClaim);

      if (isPendingResolution) {
        items.push({
          kind: 'activity',
          id: a.id,
          title: a.title || a.activityType,
          subtitle: a.location || (a.ticket ? `Ticket #${a.ticket.ticketNumber || a.ticket.id}` : 'Field Activity'),
          status: a.expenseResolutionStatus || 'UNRESOLVED',
          context: {
            activityLogId: a.id,
            activityScheduleId: a.activityScheduleId,
            activityType: a.activityType,
            activityTitle: a.title,
            ticketId: a.ticketId,
            ticketNo: a.ticket ? String(a.ticket.ticketNumber || a.ticket.id) : undefined,
            location: a.location,
            toLocation: a.location,
            date: a.endTime.split('T')[0],
          },
        });
      }
    });

    return items;
  }, [tickets, activities]);

  const handleMarkNoExpense = useCallback(async (kind: 'ticket' | 'activity', id: number) => {
    try {
      if (kind === 'ticket') {
        await expenseService.setTicketExpenseResolution(id, 'NO_EXPENSE');
      } else {
        await expenseService.setActivityExpenseResolution(id, 'NO_EXPENSE');
      }
      toast.success('Marked as No Expense incurred');
      await fetchDashboardData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to update expense status');
    }
  }, [fetchDashboardData]);

  // Loading state - Mobile optimized
  if (isLoading) {
    return (
      <div className="min-h-screen min-h-[100dvh] flex items-center justify-center px-6 relative overflow-hidden" role="status" aria-label="Loading dashboard">
        {/* Background elements */}
        <div className="fixed inset-0 bg-gradient-to-br from-[#AEBFC3]/10 via-blue-50/30 to-[#96AEC2]/20"></div>
        <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.08),_transparent_50%)]"></div>
        <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_rgba(168,85,247,0.08),_transparent_50%)]"></div>
        
        {/* Floating orbs - smaller on mobile */}
        <div className="fixed top-20 left-4 w-48 sm:w-72 h-48 sm:h-72 bg-gradient-to-br from-[#96AEC2]/15 to-[#6F8A9D]/15 rounded-full blur-3xl animate-pulse"></div>
        <div className="fixed bottom-20 right-4 w-56 sm:w-96 h-56 sm:h-96 bg-gradient-to-br from-[#E17F70]/15 to-[#EEC1BF]/15 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }}></div>
        
        <div className="text-center relative z-10 w-full max-w-sm mx-auto">
          <div className="relative mb-6 sm:mb-8">
            {/* Animated spinner - larger touch target on mobile */}
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#96AEC2] border-r-[#6F8A9D] animate-spin"></div>
              <div className="absolute inset-2 rounded-full border-4 border-transparent border-b-[#A2B9AF] border-l-[#82A094] animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }}></div>
              <div className="absolute inset-4 rounded-full border-4 border-transparent border-t-[#546A7A] border-r-[#4F6A64] animate-spin" style={{ animationDuration: '2s' }}></div>
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded-xl flex items-center justify-center shadow-lg shadow-[#96AEC2]/30">
                  <Briefcase className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-2 sm:space-y-3 px-4">
            <h2 className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-[#546A7A] via-[#6F8A9D] to-[#4F6A64] bg-clip-text text-transparent">
              Loading Dashboard
            </h2>
            <p className="text-[#5D6E73] animate-pulse font-medium text-sm sm:text-base">Preparing your workspace...</p>
            <div className="flex items-center justify-center space-x-3 mt-4 sm:mt-6">
              <div className="w-3 h-3 sm:w-2.5 sm:h-2.5 bg-[#96AEC2] rounded-full animate-bounce shadow-lg shadow-[#96AEC2]/50"></div>
              <div className="w-3 h-3 sm:w-2.5 sm:h-2.5 bg-[#6F8A9D] rounded-full animate-bounce shadow-lg shadow-[#6F8A9D]/50" style={{ animationDelay: '0.1s' }}></div>
              <div className="w-3 h-3 sm:w-2.5 sm:h-2.5 bg-[#546A7A] rounded-full animate-bounce shadow-lg shadow-[#546A7A]/50" style={{ animationDelay: '0.2s' }}></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] pb-safe pb-6 overflow-x-hidden w-full max-w-full relative touch-pan-y bg-[#AEBFC3]/10">
      {/* Premium Background - Subtle mesh gradient */}
      <div className="fixed inset-0 bg-gradient-to-br from-[#AEBFC3]/15 via-[#96AEC2]/10 to-[#AEBFC3]/15 -z-10"></div>
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(158,59,71,0.05),_transparent_40%)] -z-10"></div>
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_rgba(206,159,107,0.05),_transparent_40%)] -z-10"></div>
      
      {/* Subtle grid pattern overlay */}
      <div className="fixed inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.02)_1px,transparent_1px)] bg-[size:24px_24px] -z-10"></div>
      
      {/* Premium Header - Enhanced Coral Gradient */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-[#8B2E38] via-[#D6705E] to-[#C4915F] text-white shadow-xl shadow-[#9E3B47]/20">
        {/* Premium background effects */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-20 -right-20 w-80 h-80 bg-white/8 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-16 -left-16 w-64 h-64 bg-white/8 rounded-full blur-3xl"></div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/5 to-transparent"></div>
        </div>
        
        <div className="relative z-10 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
          <div className="max-w-7xl mx-auto">
            {/* Mobile Layout */}
            <div className="sm:hidden">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/15 backdrop-blur-md rounded-xl flex items-center justify-center border border-white/20">
                    <Briefcase className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h1 className="text-lg font-bold text-white">Service Dashboard</h1>
                    <p className="text-white/60 text-xs">Hi, <span className="text-white/90 font-medium">{user?.name?.split(' ')[0] || 'Engineer'}</span></p>
                  </div>
                </div>
                {attendanceStatus && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg backdrop-blur-md border text-xs font-bold ${
                    attendanceStatus.isCheckedIn 
                      ? 'bg-[#82A094]/20 border-[#82A094]/40 text-[#A2B9AF]' 
                      : 'bg-white/10 border-white/20 text-white/80'
                  }`}>
                    <div className={`w-2 h-2 rounded-full ${attendanceStatus.isCheckedIn ? 'bg-[#82A094] animate-pulse' : 'bg-white/50'}`}></div>
                    <span>{attendanceStatus.isCheckedIn ? 'Active' : 'Off'}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Desktop Layout */}
            <div className="hidden sm:flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/15 backdrop-blur-md rounded-xl flex items-center justify-center border border-white/20 shadow-lg">
                  <Briefcase className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-white tracking-tight">Service Dashboard</h1>
                    {attendanceStatus && (
                      <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border text-sm font-semibold ${
                        attendanceStatus.isCheckedIn 
                          ? 'bg-[#82A094]/20 border-[#82A094]/40 text-[#A2B9AF]' 
                          : 'bg-white/10 border-white/20 text-white/70'
                      }`}>
                        <div className={`w-2 h-2 rounded-full ${attendanceStatus.isCheckedIn ? 'bg-[#82A094] animate-pulse' : 'bg-white/50'}`}></div>
                        <span>{attendanceStatus.isCheckedIn ? 'On Duty' : 'Off Duty'}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-white/70 text-sm mt-0.5">
                    Welcome back, <span className="text-white font-medium">{user?.name?.split(' ')[0] || 'Service Person'}</span>
                  </p>
                </div>
              </div>
              
              {/* Date Badge */}
              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-md rounded-xl px-4 py-2.5 border border-white/15">
                <div className="w-9 h-9 bg-white/15 rounded-lg flex items-center justify-center">
                  <Calendar className="w-4 h-4 text-white" />
                </div>
                <div className="text-right">
                  <p className="text-white font-semibold text-sm">
                    {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </p>
                  <p className="text-white/60 text-xs">
                    {new Date().toLocaleDateString('en-US', { weekday: 'long' })}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Quick Stats Bar */}
      <div className="relative z-30 px-4 sm:px-6 lg:px-8 mt-4 sm:mt-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-4 gap-2 sm:gap-4">
            {/* Active */}
            <button 
              onClick={() => {
                setExpandedSections(prev => ({ ...prev, createActivity: true }));
                setTimeout(() => document.getElementById('create-activity-section')?.scrollIntoView({ behavior: 'smooth' }), 100);
              }}
              className="group bg-white rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-[#AEBFC3]/80 shadow-sm hover:shadow-md hover:border-[#92A2A5] transition-all duration-200 active:scale-[0.98]"
            >
              <div className="flex flex-col items-center sm:items-start gap-1 sm:gap-2">
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-[#96AEC2] to-[#6F8A9D] rounded-lg flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                  <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-[9px] sm:text-xs text-[#5D6E73] font-medium uppercase tracking-wider">Active</p>
                  <p className="text-lg sm:text-2xl font-bold text-[#546A7A]">{dashboardStats.activeActivities}</p>
                </div>
              </div>
            </button>

            {/* Pending */}
            <button 
              onClick={() => {
                setExpandedSections(prev => ({ ...prev, schedules: true }));
                setTimeout(() => document.getElementById('schedules-section')?.scrollIntoView({ behavior: 'smooth' }), 100);
              }}
              className="group bg-white rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-[#AEBFC3]/80 shadow-sm hover:shadow-md hover:border-[#CE9F6B] transition-all duration-200 active:scale-[0.98] relative"
            >
              {dashboardStats.pendingSchedules > 0 && (
                <div className="absolute -top-1 -right-1 w-4 h-4 sm:w-5 sm:h-5 bg-[#CE9F6B] rounded-full flex items-center justify-center shadow-lg animate-bounce">
                  <span className="text-[8px] sm:text-[10px] text-white font-bold">{dashboardStats.pendingSchedules}</span>
                </div>
              )}
              <div className="flex flex-col items-center sm:items-start gap-1 sm:gap-2">
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-[#CE9F6B] to-[#976E44] rounded-lg flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                  <Bell className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-[9px] sm:text-xs text-[#5D6E73] font-medium uppercase tracking-wider">Pending</p>
                  <p className="text-lg sm:text-2xl font-bold text-[#546A7A]">{dashboardStats.pendingSchedules}</p>
                </div>
              </div>
            </button>

            {/* Accepted */}
            <button 
              onClick={() => {
                setExpandedSections(prev => ({ ...prev, schedules: true }));
                setTimeout(() => document.getElementById('schedules-section')?.scrollIntoView({ behavior: 'smooth' }), 100);
              }}
              className="group bg-white rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-[#AEBFC3]/80 shadow-sm hover:shadow-md hover:border-[#92A2A5] transition-all duration-200 active:scale-[0.98]"
            >
              <div className="flex flex-col items-center sm:items-start gap-1 sm:gap-2">
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded-lg flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                  <CalendarCheck className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-[9px] sm:text-xs text-[#5D6E73] font-medium uppercase tracking-wider">Accepted</p>
                  <p className="text-lg sm:text-2xl font-bold text-[#546A7A]">{dashboardStats.acceptedSchedules}</p>
                </div>
              </div>
            </button>

            {/* Done */}
            <div className="bg-white rounded-xl sm:rounded-2xl p-3 sm:p-4 border border-[#AEBFC3]/80 shadow-sm">
              <div className="flex flex-col items-center sm:items-start gap-1 sm:gap-2">
                <div className="w-8 h-8 sm:w-10 sm:h-10 bg-gradient-to-br from-[#82A094] to-[#4F6A64] rounded-lg flex items-center justify-center shadow-sm">
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                </div>
                <div className="text-center sm:text-left">
                  <p className="text-[9px] sm:text-xs text-[#5D6E73] font-medium uppercase tracking-wider">Done</p>
                  <p className="text-lg sm:text-2xl font-bold text-[#546A7A]">{dashboardStats.completedToday}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
          
          {/* New Assignment Alert Banner - More prominent on mobile */}
          {dashboardStats.pendingSchedules > 0 && (
            <div className="relative rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#CE9F6B] to-[#976E44] p-4 sm:p-5 shadow-lg shadow-[#CE9F6B]/20">
              <div className="absolute inset-0 overflow-hidden rounded-xl sm:rounded-2xl">
                <div className="absolute -top-8 -right-8 w-32 h-32 bg-white/10 rounded-full blur-2xl"></div>
              </div>
              
              <div className="relative flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 bg-white/20 backdrop-blur-sm rounded-lg flex items-center justify-center">
                    <Bell className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-base sm:text-lg">
                      {dashboardStats.pendingSchedules} New Assignment{dashboardStats.pendingSchedules > 1 ? 's' : ''}
                    </h3>
                    <p className="text-white/80 text-xs sm:text-sm">Awaiting response</p>
                  </div>
                </div>
                
                <button
                  onClick={() => {
                    setExpandedSections(prev => ({ ...prev, schedules: true }));
                    setTimeout(() => document.getElementById('schedules-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
                  }}
                  className="px-4 py-2 sm:px-5 sm:py-2.5 bg-white text-[#976E44] rounded-lg font-semibold text-sm hover:bg-[#EEC1BF]/20 transition-all shadow-md active:scale-[0.98]"
                >
                  Review
                </button>
              </div>
            </div>
          )}
          {/* Live Ticket GPS Sharing Banner */}
          {liveTracking.activeTickets.length > 0 && (
            <div className="rounded-xl sm:rounded-2xl bg-gradient-to-r from-[#546A7A] to-[#4F6A64] p-4 shadow-md text-white">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 bg-white/15 rounded-xl flex items-center justify-center shrink-0">
                    <Navigation className={`w-5 h-5 ${liveTracking.isSharing && !liveTracking.isPaused ? 'animate-pulse text-emerald-300' : 'text-white/70'}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm sm:text-base">
                        {liveTracking.isPaused ? 'Live GPS Sharing Paused' : 'Live Ticket GPS Sharing Active'}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] rounded-full bg-white/20 font-semibold">
                        {liveTracking.activeTickets.length} active ticket{liveTracking.activeTickets.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <p className="text-xs text-white/80 truncate mt-0.5">
                      {liveTracking.lastPingAt
                        ? `Last update ${liveTracking.lastPingAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${liveTracking.lastCoords?.accuracy ? ` (±${Math.round(liveTracking.lastCoords.accuracy)}m)` : ''}`
                        : liveTracking.lastError || 'Sharing route & onsite coordinates with dispatcher'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => liveTracking.pingNow()}
                    className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold transition-colors"
                  >
                    Ping Now
                  </button>
                  <button
                    type="button"
                    onClick={() => liveTracking.setIsPaused(!liveTracking.isPaused)}
                    className="px-3 py-1.5 rounded-lg bg-white text-[#546A7A] hover:bg-white/90 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    {liveTracking.isPaused ? <Play className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                    {liveTracking.isPaused ? 'Resume' : 'Pause'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Pending Same-Day Expense Reminders */}
          {pendingExpenseItems.length > 0 && (
            <div className="rounded-xl sm:rounded-2xl bg-amber-50 border border-amber-200 p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <h3 className="font-bold text-sm sm:text-base">
                    {pendingExpenseItems.length} Work Item{pendingExpenseItems.length > 1 ? 's' : ''} Pending Expense Confirmation
                  </h3>
                </div>
                <span className="text-xs text-amber-700 font-medium hidden sm:inline">
                  Settle before checkout to keep submissions up to date
                </span>
              </div>
              <div className="space-y-2">
                {pendingExpenseItems.slice(0, 4).map((item) => (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl p-3 border border-amber-100"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#546A7A] truncate">{item.title}</p>
                      <p className="text-xs text-[#5D6E73] truncate">{item.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setLinkerContext(item.context)}
                        className="px-3 py-1.5 rounded-lg bg-[#4F6A64] hover:bg-[#3f5752] text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Add / Link Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkNoExpense(item.kind, item.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#AEBFC3] text-[#5D6E73] hover:bg-[#AEBFC3]/10 text-xs font-medium"
                      >
                        No Expense
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Attendance Widget */}
          <div className="bg-white rounded-xl sm:rounded-2xl border border-[#AEBFC3]/80 shadow-sm overflow-hidden">
            <CleanAttendanceWidget 
              onStatusChange={handleAttendanceChange}
              initialData={attendanceStatus}
              pendingExpensesCount={pendingExpenseItems.length}
              pendingExpenseItems={pendingExpenseItems}
              onResolveExpenseNow={(item) => setLinkerContext(item.context)}
              onMarkNoExpense={handleMarkNoExpense}
            />
          </div>

          {/* Assigned Tickets Quick Workspace */}
          <div className="bg-white rounded-xl sm:rounded-2xl border border-[#AEBFC3]/80 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 flex items-center justify-between border-b border-[#AEBFC3]/30">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gradient-to-br from-[#546A7A] to-[#6F8A9D] rounded-xl flex items-center justify-center shadow-sm">
                  <TicketIcon className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-semibold text-[#546A7A]">My Assigned Tickets</h3>
                    <span className="px-2 py-0.5 bg-[#96AEC2]/20 text-[#546A7A] text-xs font-bold rounded-full">
                      {tickets.length}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#5D6E73]">Update onsite status, share live GPS & attach ticket expenses</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.push('/service-person/tickets')}
                className="text-xs sm:text-sm font-semibold text-[#546A7A] hover:text-[#4F6A64] flex items-center gap-1"
              >
                View All
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-4 sm:p-5">
              {tickets.length === 0 ? (
                <div className="text-center py-6 text-sm text-[#5D6E73]">
                  No tickets currently assigned to you.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {tickets.slice(0, 6).map((ticket) => {
                    const expenseCount = ticket._count?.expenseClaims || 0;
                    return (
                      <div
                        key={ticket.id}
                        className="rounded-xl border border-[#AEBFC3]/50 p-3.5 hover:border-[#6F8A9D] transition-all bg-[#AEBFC3]/5 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-[#546A7A]">
                                  #{ticket.ticketNumber || ticket.id}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#96AEC2]/20 text-[#546A7A]">
                                  {ticket.status.replace(/_/g, ' ')}
                                </span>
                                {ticket.isLiveTrackingActive && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Live GPS
                                  </span>
                                )}
                              </div>
                              <h4 className="font-semibold text-sm text-[#546A7A] mt-1 line-clamp-1">
                                {ticket.title}
                              </h4>
                            </div>
                          </div>
                          {ticket.customer?.companyName && (
                            <p className="text-xs text-[#5D6E73] mt-1 flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-[#E17F70] shrink-0" />
                              {ticket.customer.companyName}
                              {ticket.asset?.serialNo ? ` • S/N: ${ticket.asset.serialNo}` : ''}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#AEBFC3]/30">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTicket(ticket);
                              setShowStatusDialog(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#546A7A] hover:bg-[#4F6A64] text-white text-xs font-semibold transition-colors"
                          >
                            Update Status
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLinkerContext({
                                ticketId: ticket.id,
                                ticketNo: String(ticket.ticketNumber || ticket.id),
                                customerId: ticket.customer?.id,
                                customerName: ticket.customer?.companyName,
                                assetId: ticket.asset?.id,
                                machineNo: ticket.asset?.serialNo,
                                poSoNo: ticket.poNumber,
                                zone: ticket.zone?.name,
                                location: ticket.customer?.address || ticket.asset?.location,
                                toLocation: ticket.customer?.address || ticket.asset?.location,
                                purpose: 'Breakdown Maintenance',
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            {expenseCount > 0 ? `Expenses (${expenseCount})` : 'Add Expense'}
                          </button>
                          <button
                            type="button"
                            onClick={() => router.push(`/service-person/tickets/${ticket.id}`)}
                            className="ml-auto px-2.5 py-1.5 rounded-lg border border-[#AEBFC3] text-[#546A7A] hover:bg-white text-xs font-medium flex items-center gap-1"
                          >
                            Open
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Create Activity Section */}
          <div id="create-activity-section" className="bg-white rounded-xl sm:rounded-2xl border border-[#AEBFC3]/80 shadow-sm overflow-hidden">
            <button
              onClick={() => toggleSection('createActivity')}
              className="w-full p-4 sm:p-5 flex items-center justify-between hover:bg-[#AEBFC3]/10 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 bg-gradient-to-br from-[#82A094] to-[#4F6A64] rounded-xl flex items-center justify-center shadow-sm">
                  <PlayCircle className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                </div>
                <div className="text-left">
                  <h3 className="text-base sm:text-lg font-semibold text-[#546A7A]">Create Activity</h3>
                  <p className="text-xs sm:text-sm text-[#5D6E73]">Start tracking a task</p>
                </div>
              </div>
              <div className={`w-8 h-8 sm:w-9 sm:h-9 bg-[#AEBFC3]/30 rounded-lg flex items-center justify-center transition-transform duration-200 ${expandedSections.createActivity ? 'rotate-180' : ''}`}>
                <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-[#5D6E73]" />
              </div>
            </button>
            
            <div className={`transition-all duration-300 ease-in-out ${expandedSections.createActivity ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0 overflow-hidden'}`}>
              <div className="border-t border-[#AEBFC3]/30 p-4 sm:p-6 space-y-6">
                {activities.filter(a => !a.endTime && a.ActivityStage?.some((stage: ActivityStage) => !stage.endTime)).length > 0 && (
                  <div className="bg-[#96AEC2]/10 rounded-xl p-4 border border-[#96AEC2]/30">
                    <h4 className="text-sm sm:text-base font-semibold text-[#546A7A] mb-3 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#6F8A9D]" />
                      Active Activities
                      <span className="px-2 py-0.5 bg-[#96AEC2]/20 text-[#546A7A] text-xs font-bold rounded-full">
                        {activities.filter(a => !a.endTime && a.ActivityStage?.some((stage: ActivityStage) => !stage.endTime)).length}
                      </span>
                    </h4>
                    <ActivityStatusManager 
                      activities={activities.filter(a => !a.endTime && a.ActivityStage?.some((stage: ActivityStage) => !stage.endTime))}
                      onActivityChange={handleActivityChange}
                    />
                  </div>
                )}
                
                <div>
                  <h4 className="text-sm sm:text-base font-semibold text-[#546A7A] mb-3 flex items-center gap-2">
                    <PlayCircle className="w-4 h-4 text-[#82A094]" />
                    New Activity
                  </h4>
                  <ActivityLogger 
                    activities={activities}
                    onActivityChange={handleActivityChange}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Scheduled Activities Section */}
          <div id="schedules-section" className="bg-white rounded-xl sm:rounded-2xl border border-[#AEBFC3]/80 shadow-sm overflow-hidden">
            <button
              onClick={() => toggleSection('schedules')}
              className="w-full p-4 sm:p-5 flex items-center justify-between hover:bg-[#AEBFC3]/10 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded-xl flex items-center justify-center shadow-sm">
                  <CalendarCheck className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                </div>
                <div className="text-left">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-semibold text-[#546A7A]">My Schedules</h3>
                    {(dashboardStats.pendingSchedules > 0 || dashboardStats.acceptedSchedules > 0) && (
                      <span className="px-2 py-0.5 bg-[#6F8A9D]/20 text-[#546A7A] text-xs font-bold rounded-full">
                        {dashboardStats.pendingSchedules + dashboardStats.acceptedSchedules}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[#5D6E73]">View scheduled tasks</p>
                </div>
              </div>
              <div className={`w-8 h-8 sm:w-9 sm:h-9 bg-[#AEBFC3]/30 rounded-lg flex items-center justify-center transition-transform duration-200 ${expandedSections.schedules ? 'rotate-180' : ''}`}>
                <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-[#5D6E73]" />
              </div>
            </button>
            
            <div className={`transition-all duration-300 ease-in-out ${expandedSections.schedules ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0 overflow-hidden'}`}>
              <div className="border-t border-[#AEBFC3]/30 p-4 sm:p-6">
                <ServicePersonSchedules onActivityStarted={fetchDashboardData} />
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Refreshing Overlay */}
      {isRefreshing && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50">
          <div className="bg-white rounded-full shadow-xl border border-[#AEBFC3] px-4 py-2 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-[#5D6E73] animate-spin" />
            <span className="text-sm text-[#5D6E73] font-medium">Updating...</span>
          </div>
        </div>
      )}

      {/* Ticket Status Dialog */}
      <TicketStatusDialogWithLocation
        ticket={selectedTicket ? {
          id: selectedTicket.id,
          ticketNumber: selectedTicket.ticketNumber,
          poNumber: selectedTicket.poNumber,
          zone: selectedTicket.zone,
          expenseResolutionStatus: selectedTicket.expenseResolutionStatus,
          title: selectedTicket.title,
          status: selectedTicket.status,
          priority: selectedTicket.priority,
          customer: selectedTicket.customer ? {
            id: selectedTicket.customer.id,
            companyName: selectedTicket.customer.companyName,
            address: selectedTicket.customer.address,
          } : undefined,
          asset: selectedTicket.asset ? {
            id: selectedTicket.asset.id,
            serialNo: selectedTicket.asset.serialNo,
            serialNumber: selectedTicket.asset.serialNo || 'N/A',
            model: selectedTicket.asset.model || 'N/A'
          } : undefined
        } : null}
        isOpen={showStatusDialog}
        onClose={handleStatusDialogClose}
        onStatusUpdate={handleStatusUpdate}
        accuracyThreshold={50}
      />

      {/* Unified Work Expense Linker */}
      {linkerContext && (
        <WorkExpenseLinker
          isOpen={Boolean(linkerContext)}
          onClose={() => setLinkerContext(null)}
          context={linkerContext}
          onSuccess={() => {
            setLinkerContext(null);
            fetchDashboardData();
          }}
        />
      )}

      {/* Custom animations */}
      <style jsx>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(-10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
          animation: fade-in 0.3s ease-out;
        }
      `}</style>
    </div>
  );
}
