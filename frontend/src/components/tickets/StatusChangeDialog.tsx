'use client';

import { useState, useMemo, useEffect } from 'react';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from './StatusBadge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiClient } from '@/lib/api/api-client';
import {
  InlineStatusExpenseFields,
  InlineExpenseDraftState,
  createInitialInlineExpenseDraft,
  draftStateFromExistingClaim,
  validateInlineExpenseDraft,
  submitInlineExpenseDraft,
  useLinkedWorkExpenseState,
  LinkedExpenseSummaryBadge,
} from '@/components/expenses/InlineStatusExpenseFields';
import { WorkExpenseContext } from '@/components/expenses/WorkExpenseLinker';
import { 
  ArrowRight, 
  AlertTriangle, 
  CheckCircle, 
  Clock, 
  XCircle, 
  Zap,
  Pause,
  Play,
  FileText,
  MapPin,
  Navigation,
  X,
  Upload,
  File,
  Camera
} from 'lucide-react';
import { UserRole } from '@/types/user.types';
import PhotoCapture, { CapturedPhoto } from '@/components/photo/PhotoCapture';
import EnhancedLocationCapture from '@/components/activity/EnhancedLocationCapture';
import { LocationData as EnhancedLocationData } from '@/hooks/useEnhancedLocation';

type StatusOption = {
  value: string;
  label: string;
  shortLabel: string;
  category: string;
  description: string;
  isDestructive?: boolean;
  requiresComment?: boolean;
};

// Define TicketStatus enum to match Prisma schema exactly
export const TicketStatus = {
  OPEN: 'OPEN',
  ASSIGNED: 'ASSIGNED',
  IN_PROCESS: 'IN_PROCESS', // Note: Backend uses IN_PROGRESS but schema has IN_PROCESS
  IN_PROGRESS: 'IN_PROGRESS', // Controller uses this instead of IN_PROCESS
  'WORK IN PROGRESS': 'WORK IN PROGRESS', // Alternative display format
  WORK_IN_PROGRESS: 'WORK_IN_PROGRESS', // Alternative underscore format
  WAITING_CUSTOMER: 'WAITING_CUSTOMER',
  ONSITE_VISIT: 'ONSITE_VISIT',
  ONSITE_VISIT_PLANNED: 'ONSITE_VISIT_PLANNED',
  ONSITE_VISIT_STARTED: 'ONSITE_VISIT_STARTED',
  ONSITE_VISIT_REACHED: 'ONSITE_VISIT_REACHED',
  ONSITE_VISIT_IN_PROGRESS: 'ONSITE_VISIT_IN_PROGRESS',
  ONSITE_VISIT_RESOLVED: 'ONSITE_VISIT_RESOLVED',
  ONSITE_VISIT_PENDING: 'ONSITE_VISIT_PENDING',
  ONSITE_VISIT_COMPLETED: 'ONSITE_VISIT_COMPLETED',
  PO_NEEDED: 'PO_NEEDED',
  PO_REACHED: 'PO_REACHED',
  PO_RECEIVED: 'PO_RECEIVED',
  SPARE_PARTS_NEEDED: 'SPARE_PARTS_NEEDED',
  SPARE_PARTS_BOOKED: 'SPARE_PARTS_BOOKED',
  SPARE_PARTS_DELIVERED: 'SPARE_PARTS_DELIVERED',
  CLOSED_PENDING: 'CLOSED_PENDING',
  CLOSED: 'CLOSED',
  CANCELLED: 'CANCELLED',
  REOPENED: 'REOPENED',
  ON_HOLD: 'ON_HOLD',
  ESCALATED: 'ESCALATED',
  RESOLVED: 'RESOLVED'
} as const;

// Export the TicketStatus enum values as a type
export type TicketStatusType = 
  | 'OPEN'
  | 'ASSIGNED'
  | 'IN_PROCESS'
  | 'IN_PROGRESS'
  | 'WORK IN PROGRESS'
  | 'WORK_IN_PROGRESS'
  | 'WAITING_CUSTOMER'
  | 'ONSITE_VISIT'
  | 'ONSITE_VISIT_PLANNED'
  | 'ONSITE_VISIT_STARTED'
  | 'ONSITE_VISIT_REACHED'
  | 'ONSITE_VISIT_IN_PROGRESS'
  | 'ONSITE_VISIT_RESOLVED'
  | 'ONSITE_VISIT_PENDING'
  | 'ONSITE_VISIT_COMPLETED'
  | 'PO_NEEDED'
  | 'PO_REACHED'
  | 'PO_RECEIVED'
  | 'SPARE_PARTS_NEEDED'
  | 'SPARE_PARTS_BOOKED'
  | 'SPARE_PARTS_DELIVERED'
  | 'CLOSED_PENDING'
  | 'CLOSED'
  | 'CANCELLED'
  | 'REOPENED'
  | 'ON_HOLD'
  | 'ESCALATED'
  | 'RESOLVED';

// Valid status transitions based on backend business logic
const validTransitions: Record<TicketStatusType, TicketStatusType[]> = {
  // Initial state - can be assigned
  [TicketStatus.OPEN]: [TicketStatus.ASSIGNED, TicketStatus.CANCELLED],
  
  // Assigned state - can start working on it or schedule onsite visit
  [TicketStatus.ASSIGNED]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.ONSITE_VISIT, 
    TicketStatus.CANCELLED
  ],
  
  // IN_PROCESS (legacy) - same as IN_PROGRESS
  [TicketStatus.IN_PROCESS]: [
    TicketStatus.WAITING_CUSTOMER, 
    TicketStatus.ONSITE_VISIT,
    TicketStatus.PO_NEEDED,
    TicketStatus.SPARE_PARTS_NEEDED,
    TicketStatus.CLOSED_PENDING,
    TicketStatus.CANCELLED,
    TicketStatus.RESOLVED,
    TicketStatus.ON_HOLD,
    TicketStatus.ESCALATED
  ],
  
  // Main working state - multiple possible next steps
  [TicketStatus.IN_PROGRESS]: [
    TicketStatus.WAITING_CUSTOMER, 
    TicketStatus.ONSITE_VISIT,
    TicketStatus.PO_NEEDED,
    TicketStatus.SPARE_PARTS_NEEDED,
    TicketStatus.CLOSED_PENDING,
    TicketStatus.CANCELLED,
    TicketStatus.RESOLVED,
    TicketStatus.ON_HOLD,
    TicketStatus.ESCALATED
  ],
  
  // Alternative formats for IN_PROGRESS - same transitions
  [TicketStatus['WORK IN PROGRESS']]: [
    TicketStatus.WAITING_CUSTOMER, 
    TicketStatus.ONSITE_VISIT,
    TicketStatus.PO_NEEDED,
    TicketStatus.SPARE_PARTS_NEEDED,
    TicketStatus.CLOSED_PENDING,
    TicketStatus.CANCELLED,
    TicketStatus.RESOLVED,
    TicketStatus.ON_HOLD,
    TicketStatus.ESCALATED
  ],
  
  [TicketStatus.WORK_IN_PROGRESS]: [
    TicketStatus.WAITING_CUSTOMER, 
    TicketStatus.ONSITE_VISIT,
    TicketStatus.PO_NEEDED,
    TicketStatus.SPARE_PARTS_NEEDED,
    TicketStatus.CLOSED_PENDING,
    TicketStatus.CANCELLED,
    TicketStatus.RESOLVED,
    TicketStatus.ON_HOLD,
    TicketStatus.ESCALATED
  ],
  
  // Waiting for customer response
  [TicketStatus.WAITING_CUSTOMER]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.ONSITE_VISIT,
    TicketStatus.CLOSED_PENDING, 
    TicketStatus.CANCELLED
  ],
  
  // Onsite visit flow - comprehensive lifecycle
  [TicketStatus.ONSITE_VISIT]: [
    TicketStatus.ONSITE_VISIT_PLANNED,
    TicketStatus.ONSITE_VISIT_STARTED, 
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],

  [TicketStatus.ONSITE_VISIT_PLANNED]: [
    TicketStatus.ONSITE_VISIT_STARTED,
    TicketStatus.ONSITE_VISIT_REACHED,
    TicketStatus.CANCELLED,
    TicketStatus.IN_PROGRESS
  ],
  
  [TicketStatus.ONSITE_VISIT_STARTED]: [
    TicketStatus.ONSITE_VISIT_REACHED,
    TicketStatus.ONSITE_VISIT_PENDING,
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.ONSITE_VISIT_REACHED]: [
    TicketStatus.ONSITE_VISIT_IN_PROGRESS,
    TicketStatus.ONSITE_VISIT_PENDING,
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.ONSITE_VISIT_IN_PROGRESS]: [
    TicketStatus.ONSITE_VISIT_RESOLVED,
    TicketStatus.ONSITE_VISIT_PENDING,
    TicketStatus.PO_NEEDED,
    TicketStatus.SPARE_PARTS_NEEDED,
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.ONSITE_VISIT_RESOLVED]: [
    TicketStatus.ONSITE_VISIT_COMPLETED,
    TicketStatus.CLOSED_PENDING
  ],
  
  [TicketStatus.ONSITE_VISIT_PENDING]: [
    TicketStatus.ONSITE_VISIT_IN_PROGRESS,
    TicketStatus.ONSITE_VISIT_COMPLETED,
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.ONSITE_VISIT_COMPLETED]: [
    TicketStatus.CLOSED_PENDING,
    TicketStatus.IN_PROGRESS
  ],
  
  // Purchase order flow
  [TicketStatus.PO_NEEDED]: [
    TicketStatus.PO_REACHED,
    TicketStatus.PO_RECEIVED, 
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.PO_REACHED]: [
    TicketStatus.PO_RECEIVED,
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.PO_RECEIVED]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],
  
  // Spare parts flow
  [TicketStatus.SPARE_PARTS_NEEDED]: [
    TicketStatus.SPARE_PARTS_BOOKED, 
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.SPARE_PARTS_BOOKED]: [
    TicketStatus.SPARE_PARTS_DELIVERED, 
    TicketStatus.CANCELLED
  ],
  
  [TicketStatus.SPARE_PARTS_DELIVERED]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],
  
  // Closing flow
  [TicketStatus.CLOSED_PENDING]: [
    TicketStatus.CLOSED, 
    TicketStatus.REOPENED
  ],
  
  // Final state - no transitions out except REOPENED
  [TicketStatus.CLOSED]: [
    TicketStatus.REOPENED
  ],
  
  // Cancelled state - can be reopened
  [TicketStatus.CANCELLED]: [
    TicketStatus.REOPENED
  ],
  
  // Reopened ticket - goes back to assigned or in process
  [TicketStatus.REOPENED]: [
    TicketStatus.ASSIGNED, 
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],
  
  // On hold state - temporarily paused
  [TicketStatus.ON_HOLD]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],
  
  // Escalated state - needs attention
  [TicketStatus.ESCALATED]: [
    TicketStatus.IN_PROGRESS, 
    TicketStatus.CANCELLED
  ],
  
  // Resolved state - ready for closing
  [TicketStatus.RESOLVED]: [
    TicketStatus.CLOSED, 
    TicketStatus.REOPENED
  ]
};

// Get available status transitions based on current status and user role
const getAvailableStatuses = (currentStatus: TicketStatusType, userRole?: UserRole): TicketStatusType[] => {
  // Handle status mapping for different variations
  let mappedStatus = currentStatus;
  
  // Map common status variations to standard values
  if (currentStatus === 'WORK IN PROGRESS' as any) {
    mappedStatus = TicketStatus.IN_PROGRESS;
  } else if (currentStatus === 'WORK_IN_PROGRESS' as any) {
    mappedStatus = TicketStatus.IN_PROGRESS;
  }
  
  const availableTransitions = validTransitions[mappedStatus] || [];
  
  // Statuses restricted for field users (service person, zone users, zone managers)
  const restrictedStatusesForFieldUsers: TicketStatusType[] = [
    'CANCELLED',
    'REOPENED',
    'ON_HOLD',
    'ESCALATED',
    'RESOLVED',
    'CLOSED'
  ];
  
  // Filter based on user role permissions
  return availableTransitions.filter(status => {
    // Service person, zone users, and zone managers cannot set these statuses
    if ((userRole === UserRole.SERVICE_PERSON || 
         userRole === UserRole.ZONE_USER || 
         userRole === UserRole.ZONE_MANAGER) && 
        restrictedStatusesForFieldUsers.includes(status)) {
      return false;
    }
    
    // Only admin can set to CLOSED (additional check for other roles)
    if (status === TicketStatus.CLOSED && userRole !== UserRole.ADMIN) {
      return false;
    }
    
    return true;
  });
};

type LocationData = {
  latitude: number;
  longitude: number;
  address?: string;
  timestamp: string;
  accuracy?: number;
  source?: 'gps' | 'manual' | 'network';
};

// Enhanced location data from our new system
type EnhancedLocationState = {
  capturedLocation: EnhancedLocationData | null;
  showLocationCapture: boolean;
  error: string | null;
};

type PhotoData = {
  photos: CapturedPhoto[];
  timestamp: string;
};

type StatusChangeDialogProps = {
  isOpen: boolean;
  currentStatus: TicketStatusType;
  ticketId?: string | number;
  activityLogId?: number | string;
  activityScheduleId?: number | string;
  userRole?: UserRole;
  ticketSummary?: {
    ticketNumber?: number | string;
    customerId?: number;
    customerName?: string;
    assetId?: number;
    machineNo?: string;
    poSoNo?: string;
    zone?: string;
    location?: string;
    linkedExpensesCount?: number;
    expenseResolutionStatus?: string;
  };
  onClose: () => void;
  onStatusChange: (status: TicketStatusType, comments?: string, location?: LocationData, photos?: PhotoData) => Promise<void>;
};

export function StatusChangeDialog({ 
  isOpen, 
  currentStatus,
  ticketId,
  activityLogId,
  activityScheduleId,
  userRole,
  ticketSummary,
  onClose, 
  onStatusChange 
}: StatusChangeDialogProps) {
  const { toast } = useToast();
  const [selectedStatus, setSelectedStatus] = useState<TicketStatusType | ''>('');
  const [comments, setComments] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expenseDraft, setExpenseDraft] = useState<InlineExpenseDraftState>(() =>
    createInitialInlineExpenseDraft({}, 'SKIP')
  );
  const { draftClaim, submittedClaims } = useLinkedWorkExpenseState({
    isOpen: isOpen && userRole === UserRole.SERVICE_PERSON,
    ticketId,
  });
  const [currentLocation, setCurrentLocation] = useState<{lat: number, lng: number, address?: string} | null>(null);
  const [isCapturingLocation, setIsCapturingLocation] = useState(false);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [reportFile, setReportFile] = useState<File | null>(null);
  
  // Enhanced location state
  const [enhancedLocationState, setEnhancedLocationState] = useState<EnhancedLocationState>({
    capturedLocation: null,
    showLocationCapture: false,
    error: null
  });
  const [lastKnownLocation, setLastKnownLocation] = useState<EnhancedLocationData | null>(null);

  // Check if status requires location capture (onsite visit statuses)
  const requiresLocation = (status: TicketStatusType): boolean => {
    const onsiteStatuses: TicketStatusType[] = [
      TicketStatus.ONSITE_VISIT_STARTED,
      TicketStatus.ONSITE_VISIT_REACHED,
      TicketStatus.ONSITE_VISIT_IN_PROGRESS,
      TicketStatus.ONSITE_VISIT_RESOLVED,
      TicketStatus.ONSITE_VISIT_COMPLETED
    ];
    return onsiteStatuses.includes(status);
  };

  // Check if status requires photo capture (when reaching onsite)
  const requiresPhoto = (status: TicketStatusType): boolean => {
    const photoRequiredStatuses: TicketStatusType[] = [
      TicketStatus.ONSITE_VISIT_REACHED
      // ONSITE_VISIT_IN_PROGRESS removed - photos not required
    ];
    return photoRequiredStatuses.includes(status);
  };

  // Handle photo capture
  const handlePhotoCapture = (photos: CapturedPhoto[]) => {
    setCapturedPhotos(photos);
  };

  // Enhanced location capture handler
  const handleEnhancedLocationCapture = (location: EnhancedLocationData) => {
    setEnhancedLocationState(prev => ({
      ...prev,
      capturedLocation: location,
      error: null,
      showLocationCapture: false
    }));
    
    // Also set legacy location for backward compatibility
    setCurrentLocation({
      lat: location.latitude,
      lng: location.longitude,
      address: location.address
    });

    const gpsCoords: [number, number] = [location.longitude, location.latitude];
    const gpsAddr = location.address || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
    setExpenseDraft((prev) => ({
      ...prev,
      place: prev.place || location.address || '',
      rows: prev.rows.map((r, i) =>
        i === 0 && r.category === 'TRAVELLING'
          ? {
              ...r,
              fromLocation: r.fromLocation || gpsAddr,
              fromCoords: r.fromCoords || gpsCoords,
            }
          : r
      ),
    }));
    
    setLastKnownLocation(location);
  };

  // Capture current location
  const captureLocation = async (): Promise<void> => {
    setIsCapturingLocation(true);
    try {
      if (!navigator.geolocation) {
        throw new Error('Geolocation is not supported by this browser');
      }

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 30000, // Increased timeout for better accuracy
          maximumAge: 0 // No cache - always get fresh location
        });
      });
      
      // Check if accuracy is good enough (less than 30 meters)
      if (position.coords.accuracy > 30) {
        }

      const { latitude, longitude } = position.coords;
      
      // Try to get address from coordinates using backend geocoding service
      let address = '';
      try {
        const response = await apiClient.get(`/geocoding/reverse?latitude=${latitude}&longitude=${longitude}`);
        
        if (response.data?.success && response.data?.data?.address) {
          address = response.data.data.address;
          } else {
          }
      } catch (geocodeError) {
        }

      setCurrentLocation({
        lat: latitude,
        lng: longitude,
        address: address || `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
      });
    } catch (error) {
      alert('Failed to capture location. Please ensure location services are enabled.');
    } finally {
      setIsCapturingLocation(false);
    }
  };

  // Auto-show enhanced location capture when onsite visit status is selected
  useEffect(() => {
    if (selectedStatus && requiresLocation(selectedStatus) && !enhancedLocationState.capturedLocation) {
      setEnhancedLocationState(prev => ({
        ...prev,
        showLocationCapture: true
      }));
    }
  }, [selectedStatus]);

  // Category icons for visual distinction
  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'Basic': return '▶';
      case 'Onsite': return '📍';
      case 'Purchase': return '🛒';
      case 'Parts': return '🔧';
      case 'Completion': return '✅';
      case 'Special': return '⚠';
      default: return '📋';
    }
  };

  // Get category color for styling - Kardex Colors
  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'Basic': return 'border-[#96AEC2]/30 bg-[#96AEC2]/10';    // Blue 1
      case 'Onsite': return 'border-[#EEC18F]/30 bg-[#EEC18F]/10';   // Sand 1
      case 'Purchase': return 'border-[#6F8A9D]/30 bg-[#6F8A9D]/10'; // Blue 2
      case 'Parts': return 'border-[#82A094]/30 bg-[#82A094]/10';    // Green 2
      case 'Completion': return 'border-[#A2B9AF]/30 bg-[#A2B9AF]/10'; // Green 1
      case 'Special': return 'border-[#E17F70]/30 bg-[#E17F70]/10';   // Red 1
      default: return 'border-[#979796]/30 bg-[#979796]/10';          // Grey 3
    }
  };

  // Status display mapping for shorter, cleaner names
  const getStatusDisplayInfo = (status: TicketStatusType) => {
    const statusMap: Record<TicketStatusType, { label: string; shortLabel: string; category: string; description: string }> = {
      [TicketStatus.OPEN]: { label: 'Open', shortLabel: 'Open', category: 'Basic', description: 'Ticket is open and awaiting assignment' },
      [TicketStatus.ASSIGNED]: { label: 'Assigned', shortLabel: 'Assigned', category: 'Basic', description: 'Assigned to a technician' },
      [TicketStatus.IN_PROCESS]: { label: 'In Process', shortLabel: 'In Process', category: 'Basic', description: 'Work is being processed' },
      [TicketStatus.IN_PROGRESS]: { label: 'In Progress', shortLabel: 'In Progress', category: 'Basic', description: 'Work is currently being done' },
      [TicketStatus['WORK IN PROGRESS']]: { label: 'Work In Progress', shortLabel: 'Work In Progress', category: 'Basic', description: 'Work is currently being done' },
      [TicketStatus.WORK_IN_PROGRESS]: { label: 'Work In Progress', shortLabel: 'Work In Progress', category: 'Basic', description: 'Work is currently being done' },
      [TicketStatus.WAITING_CUSTOMER]: { label: 'Waiting Customer', shortLabel: 'Wait Customer', category: 'Basic', description: 'Waiting for customer response' },
      [TicketStatus.RESOLVED]: { label: 'Resolved', shortLabel: 'Resolved', category: 'Completion', description: 'Issue has been resolved' },
      [TicketStatus.CLOSED]: { label: 'Closed', shortLabel: 'Closed', category: 'Completion', description: 'Ticket is closed and complete' },
      [TicketStatus.CLOSED_PENDING]: { label: 'Pending Closure', shortLabel: 'Pending Close', category: 'Completion', description: 'Awaiting admin approval to close' },
  [TicketStatus.ONSITE_VISIT]: { label: 'Onsite Visit', shortLabel: 'Onsite', category: 'Onsite', description: 'Requires onsite visit' },
  [TicketStatus.ONSITE_VISIT_PLANNED]: { label: 'Visit Planned', shortLabel: 'Visit Planned', category: 'Onsite', description: 'Onsite visit is scheduled' },
  [TicketStatus.ONSITE_VISIT_STARTED]: { label: 'Visit Started', shortLabel: 'Visit Started', category: 'Onsite', description: 'Technician started journey' },
      [TicketStatus.ONSITE_VISIT_REACHED]: { label: 'Visit Reached', shortLabel: 'Reached Site', category: 'Onsite', description: 'Technician reached location (auto-transitions to In Progress)' },
      [TicketStatus.ONSITE_VISIT_IN_PROGRESS]: { label: 'Visit In Progress', shortLabel: 'Work Onsite', category: 'Onsite', description: 'Work in progress at site' },
      [TicketStatus.ONSITE_VISIT_RESOLVED]: { label: 'Visit Resolved', shortLabel: 'Site Resolved', category: 'Onsite', description: 'Onsite work completed' },
      [TicketStatus.ONSITE_VISIT_PENDING]: { label: 'Visit Pending', shortLabel: 'Site Pending', category: 'Onsite', description: 'Onsite visit paused' },
      [TicketStatus.ONSITE_VISIT_COMPLETED]: { label: 'Visit Completed', shortLabel: 'Site Complete', category: 'Onsite', description: 'Returned from site' },
      [TicketStatus.PO_NEEDED]: { label: 'PO Needed', shortLabel: 'PO Needed', category: 'Purchase', description: 'Purchase order required' },
      [TicketStatus.PO_REACHED]: { label: 'PO Reached', shortLabel: 'PO Reached', category: 'Purchase', description: 'Purchase order delivered' },
      [TicketStatus.PO_RECEIVED]: { label: 'PO Received', shortLabel: 'PO Received', category: 'Purchase', description: 'Purchase order received' },
      [TicketStatus.SPARE_PARTS_NEEDED]: { label: 'Parts Needed', shortLabel: 'Parts Needed', category: 'Parts', description: 'Spare parts required' },
      [TicketStatus.SPARE_PARTS_BOOKED]: { label: 'Parts Booked', shortLabel: 'Parts Booked', category: 'Parts', description: 'Spare parts ordered' },
      [TicketStatus.SPARE_PARTS_DELIVERED]: { label: 'Parts Delivered', shortLabel: 'Parts Ready', category: 'Parts', description: 'Spare parts delivered' },
      [TicketStatus.ON_HOLD]: { label: 'On Hold', shortLabel: 'On Hold', category: 'Special', description: 'Ticket temporarily paused' },
      [TicketStatus.ESCALATED]: { label: 'Escalated', shortLabel: 'Escalated', category: 'Special', description: 'Escalated to higher level' },
      [TicketStatus.CANCELLED]: { label: 'Cancelled', shortLabel: 'Cancelled', category: 'Special', description: 'Ticket has been cancelled' },
      [TicketStatus.REOPENED]: { label: 'Reopened', shortLabel: 'Reopened', category: 'Special', description: 'Previously closed ticket reopened' }
    };
    return statusMap[status] || { label: status.replace(/_/g, ' '), shortLabel: status.replace(/_/g, ' '), category: 'Other', description: '' };
  };

  // Get available status options based on current status and user role
  const statusOptions = useMemo(() => {
    const availableStatuses = getAvailableStatuses(currentStatus, userRole);
    
    return availableStatuses.map(status => {
      const displayInfo = getStatusDisplayInfo(status);
      return {
        value: status,
        label: displayInfo.label,
        shortLabel: displayInfo.shortLabel,
        category: displayInfo.category,
        description: displayInfo.description,
        isDestructive: ['CANCELLED', 'CLOSED', 'ESCALATED'].includes(status),
        requiresComment: ['CANCELLED', 'CLOSED', 'CLOSED_PENDING', 'RESOLVED', 'ESCALATED', 'ON_HOLD'].includes(status)
      };
    });
  }, [currentStatus, userRole]);

  const selectedOption = selectedStatus ? statusOptions.find(opt => opt.value === selectedStatus) : null;
  const showComments = selectedOption?.requiresComment;
  const isOnsiteStart = selectedStatus === TicketStatus.ONSITE_VISIT_STARTED;
  const isArrivalOrCompletion = Boolean(
    selectedStatus &&
      [
        TicketStatus.ONSITE_VISIT_REACHED,
        TicketStatus.ONSITE_VISIT_RESOLVED,
        TicketStatus.ONSITE_VISIT_COMPLETED,
        TicketStatus.RESOLVED,
        TicketStatus.CLOSED_PENDING,
      ].includes(selectedStatus as any)
  );
  const hasCompletedResolution =
    submittedClaims.length > 0 || ticketSummary?.expenseResolutionStatus === 'NO_EXPENSE';
  const showExpensePrompt = Boolean(
    userRole === UserRole.SERVICE_PERSON &&
      ticketId &&
      selectedStatus &&
      ((isOnsiteStart && !hasCompletedResolution) ||
        (isArrivalOrCompletion && (Boolean(draftClaim) || !hasCompletedResolution)))
  );

  const expenseContext: WorkExpenseContext = useMemo(
    () => ({
      ticketId,
      ticketNo: ticketId ? String(ticketSummary?.ticketNumber || ticketId) : undefined,
      activityLogId: activityLogId ? Number(activityLogId) : undefined,
      activityScheduleId: activityScheduleId ? Number(activityScheduleId) : undefined,
      customerId: ticketSummary?.customerId,
      customerName: ticketSummary?.customerName,
      assetId: ticketSummary?.assetId,
      machineNo: ticketSummary?.machineNo,
      poSoNo: ticketSummary?.poSoNo,
      zone: ticketSummary?.zone,
      location: ticketSummary?.location || currentLocation?.address,
      toLocation: ticketSummary?.location || currentLocation?.address,
      purpose: 'Breakdown Maintenance',
    }),
    [ticketId, activityLogId, activityScheduleId, ticketSummary, currentLocation?.address]
  );

  useEffect(() => {
    if (!isOpen) return;
    const capLoc = enhancedLocationState.capturedLocation
      ? {
          latitude: enhancedLocationState.capturedLocation.latitude,
          longitude: enhancedLocationState.capturedLocation.longitude,
          address: enhancedLocationState.capturedLocation.address,
        }
      : currentLocation
        ? {
            latitude: currentLocation.lat,
            longitude: currentLocation.lng,
            address: currentLocation.address,
          }
        : null;
    setExpenseDraft(createInitialInlineExpenseDraft(expenseContext, 'SKIP', capLoc));
  }, [isOpen, ticketId, activityLogId, activityScheduleId]);

  useEffect(() => {
    if (!isOpen || !draftClaim) return;
    const capLoc = enhancedLocationState.capturedLocation
      ? {
          latitude: enhancedLocationState.capturedLocation.latitude,
          longitude: enhancedLocationState.capturedLocation.longitude,
          address: enhancedLocationState.capturedLocation.address,
        }
      : null;
    setExpenseDraft((prev) =>
      prev.existingDraftId === draftClaim.id
        ? prev
        : draftStateFromExistingClaim(draftClaim, expenseContext, capLoc)
    );
  }, [isOpen, draftClaim?.id]);

  useEffect(() => {
    if (!selectedStatus) return;
    setExpenseDraft((prev) => {
      if (prev.existingDraftId) return prev;
      return {
        ...prev,
        mode: isOnsiteStart ? 'ADD_NOW' : prev.mode === 'ADD_NOW' ? 'ADD_NOW' : 'SKIP',
      };
    });
  }, [selectedStatus, isOnsiteStart]);

  useEffect(() => {
    const cap = enhancedLocationState.capturedLocation;
    const gpsAddr = cap?.address || currentLocation?.address;
    const gpsCoords: [number, number] | null = cap
      ? [cap.longitude, cap.latitude]
      : currentLocation
        ? [currentLocation.lng, currentLocation.lat]
        : null;
    if (!gpsAddr && !gpsCoords) return;
    setExpenseDraft((prev) => ({
      ...prev,
      place: prev.place || gpsAddr || '',
      rows: prev.rows.map((r, i) =>
        i === 0 && r.category === 'TRAVELLING'
          ? {
              ...r,
              fromLocation: r.fromLocation || gpsAddr || '',
              fromCoords: r.fromCoords || gpsCoords,
            }
          : r
      ),
    }));
  }, [enhancedLocationState.capturedLocation?.address, currentLocation?.address]);

  const handleStatusChange = async () => {
    if (!selectedStatus) return;
    if (!Object.values(TicketStatus).includes(selectedStatus as TicketStatusType)) {
      return;
    }

    // Check if location is required but not captured (using enhanced location)
    if (requiresLocation(selectedStatus) && !enhancedLocationState.capturedLocation) {
      toast({
        title: 'Location Required',
        description: 'Location is required for onsite visit statuses. Please capture your location first.',
        variant: 'destructive',
      });
      return;
    }

    // Check if photo is required but not captured
    if (requiresPhoto(selectedStatus) && capturedPhotos.length === 0) {
      toast({
        title: 'Photo Required',
        description: 'Photo verification is required when reaching onsite location. Please take at least one photo.',
        variant: 'destructive',
      });
      return;
    }

    // Check if photo is required for CLOSED_PENDING
    if (selectedStatus === TicketStatus.CLOSED_PENDING && capturedPhotos.length === 0) {
      toast({
        title: 'Closure Photos Required',
        description: 'Closure report photos are required. Please take at least one photo.',
        variant: 'destructive',
      });
      return;
    }

    if (showExpensePrompt) {
      const expenseErr = validateInlineExpenseDraft(expenseDraft, { allowDraftAtStart: isOnsiteStart });
      if (expenseErr) {
        toast({
          title: 'Expense Details Needed',
          description: expenseErr,
          variant: 'destructive',
        });
        return;
      }
    }
    
    try {
      setIsSubmitting(true);
      
      // Prepare location data if required (using enhanced location)
      const locationData: LocationData | undefined = requiresLocation(selectedStatus) && enhancedLocationState.capturedLocation
        ? {
            latitude: enhancedLocationState.capturedLocation.latitude,
            longitude: enhancedLocationState.capturedLocation.longitude,
            address: enhancedLocationState.capturedLocation.address,
            timestamp: new Date().toISOString(),
            accuracy: enhancedLocationState.capturedLocation.accuracy,
            source: enhancedLocationState.capturedLocation.source
          }
        : undefined;

      // Prepare photo data if required (for onsite visit statuses OR CLOSED_PENDING)
      const photoData: PhotoData | undefined = (requiresPhoto(selectedStatus) || selectedStatus === TicketStatus.CLOSED_PENDING) && capturedPhotos.length > 0
        ? {
            photos: capturedPhotos,
            timestamp: new Date().toISOString()
          }
        : undefined;

      // Call onStatusChange with location and photo data
      await onStatusChange(selectedStatus, comments || undefined, locationData, photoData);
      
      // Upload report file if provided for CLOSED_PENDING status
      if (selectedStatus === TicketStatus.CLOSED_PENDING && reportFile && ticketId) {
        try {
          const formData = new FormData();
          formData.append('files', reportFile);
          
          const response = await apiClient.post(`/tickets/${ticketId}/reports`, formData, {
            headers: {
              'Content-Type': 'multipart/form-data',
            },
          });
          
          toast({
            title: 'Report Uploaded',
            description: `${reportFile.name} has been uploaded successfully`,
          });
        } catch (error) {
          toast({
            title: 'Report Upload Failed',
            description: 'Failed to upload report. You can upload it manually from the Reports tab.',
            variant: 'destructive',
          });
          
          // Don't fail the status change if report upload fails
          // User can always upload manually later
        }
      } else if (selectedStatus === TicketStatus.CLOSED_PENDING && !reportFile) {
        }
      
      // Auto-transition from ONSITE_VISIT_REACHED to ONSITE_VISIT_IN_PROGRESS
      if (selectedStatus === TicketStatus.ONSITE_VISIT_REACHED) {
        try {
          // Wait a moment for the first status change to be processed
          await new Promise(resolve => setTimeout(resolve, 500));
          
          // Automatically transition to in progress (reuse same location, but NOT photos - they were already saved)
          await onStatusChange(
            TicketStatus.ONSITE_VISIT_IN_PROGRESS, 
            'Automatically transitioned to in progress after reaching site',
            locationData,
            undefined // Don't pass photos again - they were already saved with REACHED status
          );
        } catch (error) {
          // Don't show error to user as the main status change was successful
        }
      }
      
      if (showExpensePrompt && ticketId) {
        try {
          const { createdClaim } = await submitInlineExpenseDraft({
            draft: expenseDraft,
            context: expenseContext,
            fallbackLocation: enhancedLocationState.capturedLocation?.address || currentLocation?.address,
          });
          if (createdClaim) {
            toast({
              title: createdClaim.status === 'DRAFT' ? 'Draft Expense Saved' : 'Expense Linked',
              description:
                createdClaim.status === 'DRAFT'
                  ? `Draft ${createdClaim.claimNumber} saved. Complete amount/bill upon arrival or completion.`
                  : `Expense claim ${createdClaim.claimNumber} saved and linked to ticket.`,
            });
          }
        } catch (expErr: any) {
          toast({
            title: 'Status Updated (Expense Save Failed)',
            description: expErr?.response?.data?.error || 'Ticket status updated, but expense could not be saved.',
            variant: 'destructive',
          });
        }
      }

      handleClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setSelectedStatus('');
    setComments('');
    setCurrentLocation(null);
    setIsCapturingLocation(false);
    setCapturedPhotos([]);
    setReportFile(null);
    setExpenseDraft(createInitialInlineExpenseDraft(expenseContext, 'SKIP'));
    setEnhancedLocationState({
      capturedLocation: null,
      showLocationCapture: false,
      error: null
    });
    onClose();
  };

  const getStatusIcon = (status: TicketStatusType) => {
    switch (status) {
      case TicketStatus.RESOLVED:
      case TicketStatus.CLOSED:
        return <CheckCircle className="h-4 w-4" />;
      case TicketStatus.CANCELLED:
        return <XCircle className="h-4 w-4" />;
      case TicketStatus.ESCALATED:
        return <AlertTriangle className="h-4 w-4" />;
      case TicketStatus.ON_HOLD:
        return <Pause className="h-4 w-4" />;
      case TicketStatus.IN_PROGRESS:
        return <Play className="h-4 w-4" />;
      default:
        return <Zap className="h-4 w-4" />;
    }
  };

  // Kardex company colors for status
  const getStatusColor = (status: TicketStatusType) => {
    switch (status) {
      case TicketStatus.RESOLVED:
      case TicketStatus.CLOSED:
        return 'text-[#82A094]';        // Green 2
      case TicketStatus.CANCELLED:
        return 'text-[#E17F70]';        // Red 1
      case TicketStatus.ESCALATED:
        return 'text-[#CE9F6B]';        // Sand 2
      case TicketStatus.ON_HOLD:
        return 'text-[#EEC18F]';        // Sand 1
      case TicketStatus.IN_PROGRESS:
        return 'text-[#96AEC2]';        // Blue 1
      default:
        return 'text-[#757777]';        // Silver 1
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && handleClose()}>
      <DialogContent className="sm:max-w-[680px] max-h-[90vh] overflow-y-auto p-0">
        {/* Premium Header */}
        <div className="bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800 px-6 py-5 rounded-t-lg">
          <DialogHeader className="space-y-2">
            <DialogTitle className="text-xl font-bold flex items-center gap-3 text-white">
              <div className="p-2 bg-white/10 rounded-lg">
                <Zap className="h-5 w-5 text-[#CE9F6B]" />
              </div>
              Update Ticket Status
            </DialogTitle>
            <DialogDescription className="text-[#92A2A5] text-sm">
              Select a new status for this ticket
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-5 p-6">
          {/* Current Status - Compact */}
          <div className="flex items-center gap-4 p-4 bg-[#AEBFC3]/10 rounded-xl border border-[#92A2A5]">
            <div className="flex-1">
              <p className="text-xs font-medium text-[#757777] mb-1.5">Current Status</p>
              <div className="flex items-center gap-2">
                <div className={`${getStatusColor(currentStatus)}`}>
                  {getStatusIcon(currentStatus)}
                </div>
                <StatusBadge status={currentStatus} />
              </div>
            </div>
            <div className="p-2 bg-[#92A2A5]/30 rounded-full">
              <ArrowRight className="h-4 w-4 text-[#5D6E73]" />
            </div>
          </div>

          {/* New Status Selection - Simple Scrollable List */}
          <div className="space-y-3">
            <Label className="text-sm font-semibold flex items-center gap-2 text-[#5D6E73]">
              <FileText className="h-4 w-4 text-[#546A7A]" />
              Select New Status
            </Label>
            
            {/* Simple scrollable status list */}
            <div 
              className="border-2 border-[#92A2A5] rounded-xl overflow-hidden"
              style={{ maxHeight: '300px', overflowY: 'auto' }}
            >
              {['Basic', 'Onsite', 'Purchase', 'Parts', 'Completion', 'Special'].map(category => {
                const categoryOptions = statusOptions.filter(option => option.category === category);
                if (categoryOptions.length === 0) return null;
                
                return (
                  <div key={category}>
                    {/* Category Header - Sticky */}
                    <div 
                      className="px-4 py-2 text-xs font-bold uppercase tracking-wide bg-[#AEBFC3]/20 border-b border-[#92A2A5] sticky top-0 z-10"
                      style={{ backgroundColor: '#f1f5f9' }}
                    >
                      {getCategoryIcon(category)} {category} Status
                    </div>
                    
                    {/* Status Options */}
                    {categoryOptions.map((option) => (
                      <div
                        key={option.value}
                        onClick={() => !isSubmitting && setSelectedStatus(option.value)}
                        className={`
                          flex items-center gap-3 px-4 py-3 cursor-pointer border-b border-[#AEBFC3]/30 last:border-b-0
                          transition-all duration-150
                          ${selectedStatus === option.value 
                            ? 'bg-[#96AEC2]/10 border-l-4 border-l-[#6F8A9D]' 
                            : 'hover:bg-[#AEBFC3]/10 border-l-4 border-l-transparent'
                          }
                          ${option.isDestructive ? 'hover:bg-[#E17F70]/10' : ''}
                          ${isSubmitting ? 'opacity-50 cursor-not-allowed' : ''}
                        `}
                      >
                        {/* Radio indicator */}
                        <div className={`
                          w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0
                          ${selectedStatus === option.value 
                            ? 'border-[#6F8A9D] bg-[#96AEC2]/100' 
                            : 'border-[#92A2A5] bg-white'
                          }
                        `}>
                          {selectedStatus === option.value && (
                            <div className="w-2 h-2 rounded-full bg-white" />
                          )}
                        </div>
                        
                        {/* Status info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`font-medium text-sm ${option.isDestructive ? 'text-[#75242D]' : 'text-[#546A7A]'}`}>
                              {option.shortLabel}
                            </span>
                            {option.isDestructive && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-[#E17F70]/20 text-[#9E3B47] rounded font-bold">!</span>
                            )}
                            {option.requiresComment && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-[#CE9F6B]/20 text-[#976E44] rounded">Note</span>
                            )}
                          </div>
                          <span className="text-xs text-[#757777]">{option.description}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Preview of selected status */}
          {selectedStatus && selectedOption && (
            <Card className="border-2 border-primary/20 bg-primary/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className={getStatusColor(selectedStatus)}>
                    {getStatusIcon(selectedStatus)}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium">New Status: {selectedOption.shortLabel}</p>
                      <Badge variant="outline" className="text-xs px-2 py-0 h-5">
                        {selectedOption.category}
                      </Badge>
                      {selectedStatus === TicketStatus.ONSITE_VISIT_REACHED && (
                        <Badge variant="secondary" className="text-xs px-2 py-0 h-5 bg-[#96AEC2]/20 text-[#546A7A]">
                          Auto-Transition
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {selectedOption.description}
                    </p>
                    {selectedStatus === TicketStatus.ONSITE_VISIT_REACHED && (
                      <div className="mt-2 p-2 bg-[#96AEC2]/10 border border-[#96AEC2] rounded-md">
                        <p className="text-xs text-[#546A7A] font-medium flex items-center gap-1">
                          <ArrowRight className="h-3 w-3" />
                          Will automatically change to "Visit In Progress" after reaching site
                        </p>
                      </div>
                    )}
                    {selectedOption.isDestructive && (
                      <p className="text-xs text-destructive mt-1 font-medium">
                        ⚠️ This action cannot be undone
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Enhanced Location Capture Section for Onsite Visit Statuses */}
          {selectedStatus && requiresLocation(selectedStatus) && (
            <div className="space-y-3">
              {/* Enhanced Location Capture Dialog */}
              {enhancedLocationState.showLocationCapture && (
                <Card className="border-2 border-[#96AEC2] bg-[#96AEC2]/10">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[#546A7A]" />
                        <p className="font-medium text-[#546A7A]">Location Required for Onsite Visit</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEnhancedLocationState(prev => ({ ...prev, showLocationCapture: false }))}
                        className="h-6 w-6 p-0 text-[#546A7A] hover:text-[#546A7A]"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <EnhancedLocationCapture
                      onLocationCapture={handleEnhancedLocationCapture}
                      previousLocation={lastKnownLocation ? {
                        latitude: lastKnownLocation.latitude,
                        longitude: lastKnownLocation.longitude,
                        accuracy: lastKnownLocation.accuracy,
                        timestamp: lastKnownLocation.timestamp,
                        source: lastKnownLocation.source,
                        address: lastKnownLocation.address || `${lastKnownLocation.latitude.toFixed(6)}, ${lastKnownLocation.longitude.toFixed(6)}`
                      } : undefined}
                      required={true}
                      enableJumpDetection={true}
                      className=""
                    />
                  </CardContent>
                </Card>
              )}

              {/* Enhanced Location Status */}
              {enhancedLocationState.capturedLocation && (
                <Card className="border-2 border-[#A2B9AF] bg-[#A2B9AF]/10">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-[#4F6A64]" />
                        <span className="text-sm font-medium text-[#4F6A64]">Location Ready for Onsite Visit</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {enhancedLocationState.capturedLocation.source === 'manual' ? (
                          <Badge variant="secondary" className="text-xs bg-[#96AEC2]/20 text-[#546A7A]">
                            <MapPin className="h-3 w-3 mr-1" />
                            Manual
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs bg-[#A2B9AF]/20 text-[#4F6A64]">
                            <Navigation className="h-3 w-3 mr-1" />
                            GPS ±{Math.round(enhancedLocationState.capturedLocation.accuracy)}m
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="text-sm text-[#4F6A64]">
                      {enhancedLocationState.capturedLocation.address || 
                       `${enhancedLocationState.capturedLocation.latitude.toFixed(6)}, ${enhancedLocationState.capturedLocation.longitude.toFixed(6)}`}
                    </div>
                    <div className="text-xs text-[#4F6A64] mt-1">
                      Captured: {new Date(enhancedLocationState.capturedLocation.timestamp).toLocaleTimeString()}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEnhancedLocationState(prev => ({ ...prev, showLocationCapture: true }))}
                      className="mt-2 text-xs text-[#4F6A64] border-[#82A094] hover:bg-[#A2B9AF]/20"
                    >
                      <Navigation className="h-3 w-3 mr-1" />
                      Recapture Location
                    </Button>
                  </CardContent>
                </Card>
              )}

              {/* Show capture button if no location captured */}
              {!enhancedLocationState.capturedLocation && !enhancedLocationState.showLocationCapture && (
                <Card className="border-2 border-[#96AEC2] bg-[#96AEC2]/10">
                  <CardContent className="p-4">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-[#546A7A]" />
                        <p className="font-medium text-[#546A7A]">Location Required</p>
                        <Badge variant="secondary" className="text-xs">Onsite Visit</Badge>
                      </div>
                      <p className="text-sm text-[#546A7A]">
                        Enhanced GPS validation is required for onsite visit tracking. High accuracy location ensures proper service verification.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEnhancedLocationState(prev => ({ ...prev, showLocationCapture: true }))}
                        className="text-[#546A7A] border-[#96AEC2] hover:bg-[#96AEC2]/20"
                      >
                        <MapPin className="h-3 w-3 mr-1" />
                        Capture Location
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Photo Capture Section for Onsite Visit Statuses */}
          {selectedStatus && requiresPhoto(selectedStatus) && (
            <PhotoCapture
              onPhotoCapture={handlePhotoCapture}
              maxPhotos={1}
              required={true}
              label="Onsite Verification Photos"
              description="Take photos to verify your presence at the customer location"
              className="mt-4"
            />
          )}

          {/* Comments Section */}
          {showComments && (
            <div className="space-y-3">
              <Label htmlFor="comments" className="text-sm font-medium flex items-center gap-2">
                <FileText className="h-4 w-4" />
                {selectedStatus === TicketStatus.CLOSED ? 'Resolution Summary' : 
                 selectedStatus === TicketStatus.CLOSED_PENDING ? 'Resolution Summary' :
                 selectedStatus === TicketStatus.CANCELLED ? 'Cancellation Reason' :
                 selectedStatus === TicketStatus.ESCALATED ? 'Escalation Details' :
                 selectedStatus === TicketStatus.RESOLVED ? 'Resolution Summary' :
                 selectedStatus === TicketStatus.ON_HOLD ? 'Hold Reason' :
                 'Additional Notes'}
                {(selectedStatus === TicketStatus.CLOSED || selectedStatus === TicketStatus.CLOSED_PENDING || selectedStatus === TicketStatus.RESOLVED) && (
                  <Badge variant="destructive" className="text-xs">Required</Badge>
                )}
              </Label>
              <Textarea
                id="comments"
                placeholder={
                  selectedStatus === TicketStatus.CLOSED 
                    ? 'Provide detailed resolution summary: What was the issue? How was it fixed? What parts were used? Any follow-up required?' 
                    : selectedStatus === TicketStatus.CLOSED_PENDING
                    ? 'Provide detailed resolution summary: What was the issue? How was it fixed? What parts were used? Any follow-up required?'
                    : selectedStatus === TicketStatus.RESOLVED
                    ? 'Provide detailed resolution summary: What was the issue? How was it fixed? What parts were used? Any follow-up required?'
                    : selectedStatus === TicketStatus.CANCELLED
                    ? 'Explain why this ticket is being cancelled...'
                    : selectedStatus === TicketStatus.ESCALATED
                    ? 'Provide escalation details and next steps...'
                    : selectedStatus === TicketStatus.ON_HOLD
                    ? 'Explain why this ticket is being put on hold...'
                    : 'Add any relevant notes or comments...'
                }
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                rows={4}
                className="w-full resize-none"
                required={selectedStatus === TicketStatus.CLOSED || selectedStatus === TicketStatus.CLOSED_PENDING || selectedStatus === TicketStatus.RESOLVED}
              />
              <p className="text-xs text-muted-foreground">
                {comments.length}/500 characters
              </p>
            </div>
          )}

          {/* Closure Report Photo Capture for CLOSED_PENDING */}
          {selectedStatus === TicketStatus.CLOSED_PENDING && (
            <div className="space-y-2 mt-4">
              <Label className="text-sm font-medium flex items-center gap-2">
                <Camera className="h-4 w-4" />
                Closure Report Photos
                <Badge variant="destructive" className="text-xs">Required</Badge>
              </Label>
              <PhotoCapture
                onPhotoCapture={handlePhotoCapture}
                maxPhotos={3}
                required={true}
                label="Completion Photos"
                description="Take photos of the completed work"
              />
            </div>
          )}
          {/* Inline Expense Fields on Onsite Start (or completing a saved Draft) */}
          {userRole === UserRole.SERVICE_PERSON && ticketId && selectedStatus && hasCompletedResolution && (
            <div className="mt-4">
              <LinkedExpenseSummaryBadge
                submittedClaims={submittedClaims}
                expenseResolutionStatus={ticketSummary?.expenseResolutionStatus}
              />
            </div>
          )}

          {showExpensePrompt && (
            <div className="mt-4">
              <InlineStatusExpenseFields
                value={expenseDraft}
                onChange={setExpenseDraft}
                context={expenseContext}
                allowSkip={!isOnsiteStart && !draftClaim}
                allowDraftAtStart={isOnsiteStart}
                isCompletingDraft={Boolean(draftClaim)}
                capturedLocation={
                  enhancedLocationState.capturedLocation
                    ? {
                        latitude: enhancedLocationState.capturedLocation.latitude,
                        longitude: enhancedLocationState.capturedLocation.longitude,
                        address: enhancedLocationState.capturedLocation.address,
                      }
                    : currentLocation
                      ? {
                          latitude: currentLocation.lat,
                          longitude: currentLocation.lng,
                          address: currentLocation.address,
                        }
                      : null
                }
                linkedCount={submittedClaims.length || ticketSummary?.linkedExpensesCount || 0}
                disabled={isSubmitting}
              />
            </div>
          )}
        </div>

        {/* Action Buttons - Sticky Footer */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#92A2A5] bg-[#AEBFC3]/10 rounded-b-lg">
          <Button 
            variant="outline" 
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-6 h-11 font-medium border-[#92A2A5] hover:bg-[#AEBFC3]/20"
          >
            Cancel
          </Button>
          <Button 
            onClick={handleStatusChange}
            disabled={!selectedStatus || isSubmitting || (showComments && !comments.trim()) || 
              ((selectedStatus === TicketStatus.CLOSED || selectedStatus === TicketStatus.CLOSED_PENDING || selectedStatus === TicketStatus.RESOLVED) && !comments.trim()) ||
              (requiresLocation(selectedStatus) && !enhancedLocationState.capturedLocation && !currentLocation) ||
              (requiresPhoto(selectedStatus) && capturedPhotos.length === 0) ||
              (selectedStatus === TicketStatus.CLOSED_PENDING && capturedPhotos.length === 0)}
            variant={selectedOption?.isDestructive ? 'destructive' : 'default'}
            className={`px-6 h-11 font-semibold shadow-md transition-all ${
              selectedOption?.isDestructive 
                ? 'bg-[#9E3B47] hover:bg-[#75242D]' 
                : 'bg-gradient-to-r from-[#546A7A] to-[#546A7A] hover:from-[#546A7A] hover:to-[#546A7A]'
            }`}
          >
            {isSubmitting ? (
              <>
                <Clock className="h-4 w-4 mr-2 animate-spin" />
                Updating...
              </>
            ) : (
              <>
                <CheckCircle className="h-4 w-4 mr-2" />
                Update Status
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
