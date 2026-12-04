'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import {
  Play,
  Pause,
  Square,
  Clock,
  MapPin,
  CheckCircle,
  AlertCircle,
  Activity,
  ArrowRight,
  Timer,
  Navigation,
  Settings,
  Loader2
} from 'lucide-react';
import { apiClient } from '@/lib/api/api-client';
import { expenseService } from '@/services/expense.service';
import { StatusChangeDialog, TicketStatusType } from '@/components/tickets/StatusChangeDialog';
import { UserRole } from '@/types/user.types';
import EnhancedLocationCapture from './EnhancedLocationCapture';
import { LocationData } from '@/hooks/useEnhancedLocation';
import PhotoCapture, { CapturedPhoto } from '@/components/photo/PhotoCapture';
import ReportUpload from './ReportUpload';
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
import { WorkExpenseContext, ACTIVITY_TYPE_TO_PURPOSE_MAP } from '@/components/expenses/WorkExpenseLinker';

// Map TicketStatus to StageType (from Prisma schema)
const TICKET_STATUS_TO_STAGE_TYPE: Record<string, string> = {
  'IN_PROGRESS': 'WORK_IN_PROGRESS',
  'WAITING_CUSTOMER': 'WORK_IN_PROGRESS', // Customer interaction is still work
  'ONSITE_VISIT_STARTED': 'TRAVELING',
  'ONSITE_VISIT_REACHED': 'ARRIVED',
  'ONSITE_VISIT_IN_PROGRESS': 'WORK_IN_PROGRESS',
  'ONSITE_VISIT_RESOLVED': 'COMPLETED',
  'ONSITE_VISIT_COMPLETED': 'COMPLETED',
  'CLOSED_PENDING': 'COMPLETED',
  'CLOSED': 'COMPLETED',
  'RESOLVED': 'COMPLETED',
  'ASSIGNED': 'STARTED',
  'ON_HOLD': 'WORK_IN_PROGRESS'
};

// Activity types with enhanced metadata
const ACTIVITY_TYPES = [
  {
    value: "TICKET_WORK",
    label: "Ticket Work",
    icon: "🎫",
    color: "bg-[#96AEC2]/20 text-[#546A7A]",
    stages: ['IN_PROGRESS', 'WAITING_CUSTOMER', 'ONSITE_VISIT_STARTED', 'ONSITE_VISIT_REACHED', 'ONSITE_VISIT_IN_PROGRESS', 'ONSITE_VISIT_RESOLVED', 'ONSITE_VISIT_COMPLETED', 'CLOSED_PENDING']
  },
  {
    value: "PO_DISCUSSION",
    label: "PO Discussion",
    icon: "💼",
    color: "bg-[#6F8A9D]/20 text-[#546A7A]",
    stages: ['STARTED', 'TRAVELING', 'ARRIVED', 'PLANNING', 'DOCUMENTATION', 'COMPLETED']
  },
  {
    value: "SPARE_REPLACEMENT",
    label: "Spare Replacement",
    icon: "🔧",
    color: "bg-[#CE9F6B]/20 text-[#976E44]",
    stages: ['STARTED', 'TRAVELING', 'ARRIVED', 'ASSESSMENT', 'EXECUTION', 'TESTING', 'CUSTOMER_HANDOVER', 'COMPLETED']
  },
  {
    value: "TRAVEL",
    label: "Travel",
    icon: "🚗",
    color: "bg-[#A2B9AF]/20 text-[#4F6A64]",
    stages: ['STARTED', 'TRAVELING', 'ARRIVED', 'COMPLETED']
  },
  {
    value: "TRAINING",
    label: "Training",
    icon: "📚",
    color: "bg-[#546A7A]/20 text-[#546A7A]",
    stages: ['STARTED', 'PREPARATION', 'WORK_IN_PROGRESS', 'DOCUMENTATION', 'COMPLETED']
  },
  {
    value: "REVIEW_MEETING",
    label: "Review Meeting",
    icon: "👥",
    color: "bg-[#EEC1BF]/20 text-pink-800",
    stages: ['STARTED', 'TRAVELING', 'ARRIVED', 'PLANNING', 'DOCUMENTATION', 'COMPLETED']
  },
  {
    value: "RELOCATION",
    label: "Relocation",
    icon: "📦",
    color: "bg-[#CE9F6B]/20 text-[#976E44]",
    stages: ['STARTED', 'PREPARATION', 'TRAVELING', 'ARRIVED', 'EXECUTION', 'CLEANUP', 'COMPLETED']
  },
  {
    value: "MAINTENANCE_PLANNED",
    label: "Maintenance Planned",
    icon: "🔧",
    color: "bg-[#82A094]/20 text-[#4F6A64]",
    stages: ['STARTED', 'PREPARATION', 'TRAVELING', 'ARRIVED', 'ASSESSMENT', 'EXECUTION', 'TESTING', 'CLEANUP', 'COMPLETED']
  },
  {
    value: "INSTALLATION",
    label: "Installation",
    icon: "🔨",
    color: "bg-[#E17F70]/20 text-[#75242D]",
    stages: ['STARTED', 'PREPARATION', 'TRAVELING', 'ARRIVED', 'PLANNING', 'EXECUTION', 'TESTING', 'CUSTOMER_HANDOVER', 'COMPLETED']
  },
  {
    value: "DOCUMENTATION",
    label: "Documentation",
    icon: "📝",
    color: "bg-[#AEBFC3]/20 text-[#546A7A]",
    stages: ['STARTED', 'PREPARATION', 'WORK_IN_PROGRESS', 'DOCUMENTATION', 'COMPLETED']
  },
  {
    value: "WORK_FROM_HOME",
    label: "Work From Home",
    icon: "🏠",
    color: "bg-[#82A094]/20 text-[#4F6A64]",
    stages: ['STARTED', 'WORK_IN_PROGRESS', 'COMPLETED']
  },
  {
    value: "OTHER",
    label: "Other",
    icon: "📋",
    color: "bg-[#AEBFC3]/20 text-[#546A7A]",
    stages: ['STARTED', 'WORK_IN_PROGRESS', 'COMPLETED']
  },
];

// Stage definitions with enhanced metadata
const STAGE_DEFINITIONS: Record<string, { label: string; icon: string; color: string; description: string }> = {
  // Generic stages
  'STARTED': { label: 'Started', icon: '🚀', color: 'bg-[#96AEC2]/20 text-[#546A7A]', description: 'Activity has begun' },
  'TRAVELING': { label: 'Traveling', icon: '🚗', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'En route to location' },
  'ARRIVED': { label: 'Arrived', icon: '📍', color: 'bg-[#A2B9AF]/20 text-[#4F6A64]', description: 'Reached destination' },
  'WORK_IN_PROGRESS': { label: 'In Progress', icon: '⚡', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Work is ongoing' },
  'COMPLETED': { label: 'Completed', icon: '✅', color: 'bg-[#A2B9AF]/20 text-[#4F6A64]', description: 'Activity finished' },
  'ASSESSMENT': { label: 'Assessment', icon: '🔍', color: 'bg-[#6F8A9D]/20 text-[#546A7A]', description: 'Evaluating situation' },
  'PLANNING': { label: 'Planning', icon: '📋', color: 'bg-[#546A7A]/20 text-[#546A7A]', description: 'Planning approach' },
  'EXECUTION': { label: 'Execution', icon: '🔧', color: 'bg-[#E17F70]/20 text-[#75242D]', description: 'Executing the work' },
  'TESTING': { label: 'Testing', icon: '🧪', color: 'bg-[#96AEC2]/20 text-[#546A7A]', description: 'Testing results' },
  'DOCUMENTATION': { label: 'Documentation', icon: '📝', color: 'bg-[#AEBFC3]/20 text-[#546A7A]', description: 'Documenting work' },
  'CUSTOMER_HANDOVER': { label: 'Customer Handover', icon: '🤝', color: 'bg-[#EEC1BF]/20 text-pink-800', description: 'Handing over to customer' },
  'PREPARATION': { label: 'Preparation', icon: '🧰', color: 'bg-[#6F8A9D]/20 text-[#546A7A]', description: 'Preparing for work' },
  'CLEANUP': { label: 'Cleanup', icon: '🧹', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Cleaning up work area' },

  // Ticket-specific workflow stages (using actual TicketStatus enum values)
  'IN_PROGRESS': { label: 'Start Work', icon: '🔧', color: 'bg-[#96AEC2]/20 text-[#546A7A]', description: 'Begin working on this ticket' },
  'ONSITE_VISIT_STARTED': { label: 'Travel to Site', icon: '🚗', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Traveling to customer location' },
  'ONSITE_VISIT_REACHED': { label: 'Arrived at Site', icon: '📍', color: 'bg-[#A2B9AF]/20 text-[#4F6A64]', description: 'Reached customer location' },
  'ONSITE_VISIT_IN_PROGRESS': { label: 'Working Onsite', icon: '🔨', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Currently working at customer site' },
  'ONSITE_VISIT_RESOLVED': { label: 'Complete Work', icon: '✅', color: 'bg-[#A2B9AF]/20 text-[#4F6A64]', description: 'Work completed at customer site' },
  'ONSITE_VISIT_COMPLETED': { label: 'Onsite Visit Completed', icon: '🏁', color: 'bg-[#A2B9AF]/20 text-[#4F6A64]', description: 'Onsite visit has been completed' },
  'CLOSED_PENDING': { label: 'Closed Pending', icon: '⏳', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Ticket closed pending final confirmation' },
  'WAITING_CUSTOMER': { label: 'Waiting for Customer', icon: '⏳', color: 'bg-[#CE9F6B]/20 text-[#976E44]', description: 'Waiting for customer response or availability' },
};

interface Activity {
  id: number;
  activityType: string;
  title: string;
  description?: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  location?: string;
  latitude?: number;
  longitude?: number;
  metadata?: any;
  expenseResolutionStatus?: string;
  activityScheduleId?: number;
  activitySchedule?: {
    id: number;
    zone?: { id: number; name: string };
    customer?: { id?: number; companyName?: string; address?: string };
  };
  expenseClaims?: any[];
  ticketId?: number;
  ticket?: {
    id: number;
    ticketNumber?: number;
    poNumber?: string;
    expenseResolutionStatus?: string;
    title: string;
    status: string;
    priority: string;
    customer?: {
      id?: number;
      companyName?: string;
      address?: string;
    };
    asset?: {
      id?: number;
      serialNo?: string;
    };
  };
  ActivityStage?: ActivityStage[];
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

interface ActivityStatusManagerProps {
  activities?: Activity[];
  onActivityChange?: () => void;
}

export default function ActivityStatusManager({ activities = [], onActivityChange }: ActivityStatusManagerProps) {
  const [activeActivities, setActiveActivities] = useState<Activity[]>([]);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [showStageDialog, setShowStageDialog] = useState(false);
  const [selectedStage, setSelectedStage] = useState<string>('');
  const [stageNotes, setStageNotes] = useState<string>('');
  const [isUpdatingStage, setIsUpdatingStage] = useState(false);
  const [stageExpenseDraft, setStageExpenseDraft] = useState<InlineExpenseDraftState>(() =>
    createInitialInlineExpenseDraft({}, 'SKIP')
  );
  const [enhancedStageLocation, setEnhancedStageLocation] = useState<LocationData | null>(null);
  // Legacy location state (keeping for compatibility)
  const [stageLocation, setStageLocation] = useState<{ lat: number, lng: number, address?: string } | null>(null);
  const [isCapturingLocation, setIsCapturingLocation] = useState(false);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [showReportDialog, setShowReportDialog] = useState(false);
  const [pendingStageData, setPendingStageData] = useState<any>(null);
  const { toast } = useToast();

  const { draftClaim: stageDraftClaim, submittedClaims: stageSubmittedClaims } = useLinkedWorkExpenseState({
    isOpen: showStageDialog,
    activityLogId: selectedActivity?.id,
  });

  const buildActivityExpenseContext = useCallback(
    (activity: Activity | null, fallbackLoc?: { address?: string } | null): WorkExpenseContext => {
      if (!activity) return {};
      return {
        activityLogId: activity.id,
        activityScheduleId: activity.activityScheduleId,
        activityType: activity.activityType,
        activityTitle: activity.title,
        ticketId: activity.ticketId,
        ticketNo: activity.ticket ? String(activity.ticket.ticketNumber || activity.ticket.id) : undefined,
        customerId: activity.ticket?.customer?.id ?? activity.activitySchedule?.customer?.id,
        customerName: activity.ticket?.customer?.companyName ?? activity.activitySchedule?.customer?.companyName,
        assetId: activity.ticket?.asset?.id,
        machineNo: activity.ticket?.asset?.serialNo,
        poSoNo: activity.ticket?.poNumber,
        zone: activity.activitySchedule?.zone?.name,
        location: activity.location || activity.ticket?.customer?.address || activity.activitySchedule?.customer?.address || fallbackLoc?.address,
        toLocation: activity.location || activity.ticket?.customer?.address || activity.activitySchedule?.customer?.address || fallbackLoc?.address,
        purpose: ACTIVITY_TYPE_TO_PURPOSE_MAP[activity.activityType] || 'Other',
        date: new Date().toISOString().split('T')[0],
      };
    },
    []
  );

  const stageExpenseContext = useMemo(
    () => buildActivityExpenseContext(selectedActivity, enhancedStageLocation),
    [selectedActivity, enhancedStageLocation, buildActivityExpenseContext]
  );

  const getActivityType = (type: string) => {
    return ACTIVITY_TYPES.find(at => at.value === type) || ACTIVITY_TYPES[ACTIVITY_TYPES.length - 1];
  };

  const isFieldActivityEligible = Boolean(
    selectedActivity && !['WORK_FROM_HOME', 'BREAK'].includes(selectedActivity.activityType)
  );
  const selectedActivityHasTravelStage = Boolean(
    selectedActivity && getActivityType(selectedActivity.activityType).stages.includes('TRAVELING')
  );
  const isStageExpenseStart = Boolean(
    selectedStage &&
    isFieldActivityEligible &&
    (selectedStage === 'TRAVELING' || (!selectedActivityHasTravelStage && selectedStage === 'WORK_IN_PROGRESS'))
  );
  const isStageExpenseEnd = Boolean(
    selectedStage && isFieldActivityEligible && ['ARRIVED', 'COMPLETED'].includes(selectedStage)
  );
  const stageHasCompletedResolution = Boolean(
    stageSubmittedClaims.length > 0 || selectedActivity?.expenseResolutionStatus === 'NO_EXPENSE'
  );
  const shouldRenderStageExpenseForm = Boolean(
    selectedStage &&
    isFieldActivityEligible &&
    ((isStageExpenseStart && !stageHasCompletedResolution) ||
      (isStageExpenseEnd && (Boolean(stageDraftClaim) || !stageHasCompletedResolution)))
  );

  useEffect(() => {
    if (!showStageDialog || !selectedActivity || !stageDraftClaim) return;
    setStageExpenseDraft((prev) =>
      prev.existingDraftId === stageDraftClaim.id
        ? prev
        : draftStateFromExistingClaim(stageDraftClaim, stageExpenseContext, enhancedStageLocation)
    );
  }, [showStageDialog, selectedActivity?.id, stageDraftClaim?.id]);

  useEffect(() => {
    // Filter active activities (those without endTime, including WORK_FROM_HOME)
    const active = activities.filter(activity => !activity.endTime);
    setActiveActivities(active);
  }, [activities]);

  const getCurrentStage = (activity: Activity): string => {
    if (!activity.ActivityStage || activity.ActivityStage.length === 0) {
      // Return appropriate starting stage based on activity type
      return activity.activityType === 'TICKET_WORK' ? 'IN_PROGRESS' : 'STARTED';
    }

    // Find the latest stage without endTime (current active stage)
    const activeStage = activity.ActivityStage.find(stage => !stage.endTime);
    if (activeStage) {
      return activeStage.stage;
    }

    // If all stages are completed, return the last one
    const sortedStages = activity.ActivityStage.sort((a, b) =>
      new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
    return sortedStages[0]?.stage || (activity.activityType === 'TICKET_WORK' ? 'IN_PROGRESS' : 'STARTED');
  };

  const getNextAvailableStages = (activity: Activity): string[] => {
    const activityType = getActivityType(activity.activityType);
    const currentStage = getCurrentStage(activity);
    const currentIndex = activityType.stages.indexOf(currentStage);

    // Smart stage progression: Show next 2-3 logical stages + COMPLETED
    // This reduces confusion while maintaining flexibility

    if (currentIndex === -1) {
      // If current stage not found, show all stages
      return activityType.stages;
    }

    // For TICKET_WORK, show all stages (it's already flexible by nature)
    if (activity.activityType === 'TICKET_WORK') {
      return activityType.stages.filter(stage => stage !== currentStage);
    }

    // For other activities: Show next 2-3 stages + COMPLETED option
    const nextStages: string[] = [];

    // Add immediate next stage
    if (currentIndex + 1 < activityType.stages.length) {
      nextStages.push(activityType.stages[currentIndex + 1]);
    }

    // Add one more stage ahead (for flexibility)
    if (currentIndex + 2 < activityType.stages.length) {
      nextStages.push(activityType.stages[currentIndex + 2]);
    }

    // Always allow jumping to COMPLETED (for quick finish)
    const completedStage = activityType.stages[activityType.stages.length - 1];
    if (completedStage === 'COMPLETED' && !nextStages.includes('COMPLETED')) {
      nextStages.push('COMPLETED');
    }

    return nextStages;
  };

  // Check if a stage requires location capture - ALL stages now require location
  const requiresLocation = (stage: string): boolean => {
    // All stages require location tracking for better activity monitoring
    return true;
  };

  // Check if a stage requires photo capture (for verification and documentation)
  // Optimized to balance accountability with user experience
  const requiresPhoto = (stage: string): boolean => {
    const photoRequiredStages = [
      // Critical verification stages only
      'ARRIVED',                      // Proof of arrival at location
      'ONSITE_VISIT_REACHED',        // Proof of onsite arrival (TICKET_WORK)
      'ONSITE_VISIT_RESOLVED',       // Proof of issue resolution (TICKET_WORK)
      'EXECUTION',                    // During work execution (SPARE_REPLACEMENT, RELOCATION, MAINTENANCE, INSTALLATION)
      'CUSTOMER_HANDOVER',           // Final handover proof (INSTALLATION)
      'WORK_IN_PROGRESS',            // Work session proof (TRAINING, DOCUMENTATION, WORK_FROM_HOME, OTHER)
      'COMPLETED'                     // Final completion proof (most activities)
    ];
    return photoRequiredStages.includes(stage);
  };

  // Handle photo capture
  const handlePhotoCapture = (photos: CapturedPhoto[]) => {
    setCapturedPhotos(photos);
  };

  // Enhanced location capture handler
  const handleEnhancedLocationCapture = useCallback((location: LocationData) => {
    setEnhancedStageLocation(location);

    // Also set legacy location for backward compatibility
    setStageLocation({
      lat: location.latitude,
      lng: location.longitude,
      address: location.address
    });

    const gpsCoords: [number, number] = [location.longitude, location.latitude];
    const gpsAddr = location.address || `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
    setStageExpenseDraft((prev) => ({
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
  }, []);

  // Legacy GPS capture function (kept for compatibility)
  const captureStageLocation = async (): Promise<void> => {
    // This is now handled by the EnhancedLocationCapture component
  };

  // Auto-capture location when location-required stage is selected
  useEffect(() => {
    if (selectedStage && requiresLocation(selectedStage) && !stageLocation && !isCapturingLocation) {
      captureStageLocation();
    }
  }, [selectedStage]);

  const handleStageUpdate = async () => {
    if (!selectedActivity || !selectedStage) {
      return;
    }

    // Check if location is required but not captured (using enhanced location)
    if (requiresLocation(selectedStage) && !enhancedStageLocation) {
      toast({
        title: "Location Required",
        description: "Location is required for this stage. Please capture your location first.",
        variant: "destructive",
      });
      return;
    }

    // Check if photo is required but not captured
    if (requiresPhoto(selectedStage) && capturedPhotos.length === 0) {
      toast({
        title: "Photo Required",
        description: "Photo verification is required for this stage. Please take at least one photo.",
        variant: "destructive",
      });
      return;
    }

    const targetActivity = selectedActivity;
    const targetStage = selectedStage;
    const capturedLocSnapshot = enhancedStageLocation;

    if (shouldRenderStageExpenseForm) {
      const expenseErr = validateInlineExpenseDraft(stageExpenseDraft, {
        allowDraftAtStart: isStageExpenseStart,
      });
      if (expenseErr) {
        toast({
          title: "Expense Details Needed",
          description: expenseErr,
          variant: "destructive",
        });
        return;
      }
    }

    try {
      setIsUpdatingStage(true);

      const startTime = new Date().toISOString();

      // Create stage data with enhanced location and photos if available
      const stageData = {
        stage: targetStage,
        notes: stageNotes || undefined,
        startTime,
        ...(capturedLocSnapshot && {
          latitude: capturedLocSnapshot.latitude,
          longitude: capturedLocSnapshot.longitude,
          location: capturedLocSnapshot.address || `${capturedLocSnapshot.latitude}, ${capturedLocSnapshot.longitude}`,
          accuracy: capturedLocSnapshot.accuracy,
          locationSource: capturedLocSnapshot.source
        }),
        ...(capturedPhotos.length > 0 && {
          photos: capturedPhotos.map(photo => ({
            filename: photo.filename,
            dataUrl: photo.dataUrl,
            size: photo.size,
            timestamp: photo.timestamp
          }))
        })
      };

      // Create new stage - backend will automatically end any existing active stage
      await apiClient.post(`/activities/${targetActivity.id}/stages`, stageData);

      if (shouldRenderStageExpenseForm) {
        try {
          const { createdClaim } = await submitInlineExpenseDraft({
            draft: stageExpenseDraft,
            context: buildActivityExpenseContext(targetActivity, capturedLocSnapshot),
            fallbackLocation: capturedLocSnapshot?.address || targetActivity.location,
          });
          if (createdClaim) {
            toast({
              title: createdClaim.status === 'DRAFT' ? "Draft Expense Saved" : "Stage & Expense Saved",
              description:
                createdClaim.status === 'DRAFT'
                  ? `Draft ${createdClaim.claimNumber} saved. Complete amount/bill on arrival or completion.`
                  : `Expense ${createdClaim.claimNumber} linked to this activity.`,
            });
          }
        } catch (expErr: any) {
          toast({
            title: "Stage Updated (Expense Save Failed)",
            description: expErr?.response?.data?.error || "Stage saved, but expense could not be linked.",
            variant: "destructive",
          });
        }
      }

      // Close dialog and reset state
      setShowStageDialog(false);
      setSelectedActivity(null);
      setSelectedStage('');
      setStageNotes('');
      setStageLocation(null);
      setEnhancedStageLocation(null);
      setCapturedPhotos([]);
      setStageExpenseDraft(createInitialInlineExpenseDraft({}, 'SKIP'));

      // Refresh data - ensure it completes
      try {
        if (onActivityChange) {
          await onActivityChange();
        }
      } catch (refreshError) {
        console.error('Error refreshing activities:', refreshError);
      }
    } catch (error: any) {
      console.error('Error updating activity stage:', error);

      // Provide specific error messages based on error type
      let errorMessage = "Failed to update activity stage. Please try again.";

      if (error.response?.status === 404) {
        errorMessage = "Activity not found or already ended. Please refresh and try again.";
      } else if (error.response?.status === 409) {
        errorMessage = "Time slot conflict. Please try again.";
      } else if (error.message?.includes('timeout') || error.message?.includes('Timeout')) {
        errorMessage = "Request timed out. Please check your connection and try again.";
      } else if (error.message?.includes('Network')) {
        errorMessage = "Network error. Please check your connection.";
      }

      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsUpdatingStage(false);
    }
  };

  const handleReportUploadSuccess = async () => {
    if (!selectedActivity || !pendingStageData) {
      return;
    }

    try {
      setIsUpdatingStage(true);
      // Create new stage with pending data - backend will end any existing active stage
      await apiClient.post(`/activities/${selectedActivity.id}/stages`, pendingStageData);

      // Close dialogs and reset
      setShowReportDialog(false);
      setSelectedActivity(null);
      setSelectedStage('');
      setStageNotes('');
      setStageLocation(null);
      setEnhancedStageLocation(null);
      setCapturedPhotos([]);
      setPendingStageData(null);

      // Refresh data
      if (onActivityChange) {
        onActivityChange();
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to complete activity. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingStage(false);
    }
  };

  const handleStatusChange = async (status: TicketStatusType, comments?: string, location?: any, photos?: any) => {
    if (!selectedActivity) {
      return;
    }

    if (!selectedActivity.ticketId) {
      toast({
        title: "Error",
        description: "This activity is not associated with a ticket. Cannot update status.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Use the same approach as admin and zone users - update ticket status directly
      const requestData = {
        status,
        comments: comments || `Status changed to ${status}`,
        ...(location && {
          location: {
            latitude: location.latitude,
            longitude: location.longitude,
            address: location.address,
            timestamp: location.timestamp || new Date().toISOString()
          }
        }),
        ...(photos && {
          photos: {
            photos: photos.photos,
            timestamp: photos.timestamp || new Date().toISOString()
          }
        })
      };

      // Update ticket status using the same endpoint as admin/zone users
      await apiClient.patch(`/tickets/${selectedActivity.ticketId}/status`, requestData);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update ticket status. Please try again.",
        variant: "destructive",
      });
      throw error;
    }
  };

  const formatDuration = (startTime: string, endTime?: string): string => {
    const start = new Date(startTime);
    const end = endTime ? new Date(endTime) : new Date();
    const diffMs = end.getTime() - start.getTime();
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    const hours = Math.floor(diffMinutes / 60);
    const minutes = diffMinutes % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  };

  if (activeActivities.length === 0) {
    return (
      <div className="text-center py-6">
        <div className="text-4xl mb-3">📋</div>
        <p className="text-sm text-[#AEBFC3]0">No active activities</p>
        <p className="text-xs text-[#979796] mt-1">Start an activity to manage its progress</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {activeActivities.map((activity) => {
        const activityType = getActivityType(activity.activityType);
        const currentStage = getCurrentStage(activity);
        const nextStages = getNextAvailableStages(activity);
        const stageInfo = STAGE_DEFINITIONS[currentStage];

        return (
          <div key={activity.id} className="bg-white border border-[#92A2A5] rounded-xl p-3 shadow-sm">
            <div className="space-y-3">
              {/* Header with Activity Type and Stage */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-base flex-shrink-0">{activityType.icon}</span>
                  <Badge className={`${activityType.color} text-xs px-2 py-1 truncate`}>
                    {activityType.label}
                  </Badge>
                </div>
                <Badge variant="outline" className={`${stageInfo?.color} text-xs px-2 py-1 flex-shrink-0`}>
                  {stageInfo?.icon} {stageInfo?.label}
                </Badge>
              </div>

              {/* Activity Title */}
              <div>
                <h3 className="font-bold text-sm sm:text-base text-[#546A7A] line-clamp-2 leading-tight">{activity.title}</h3>
                {activity.description && (
                  <p className="text-[#5D6E73] text-xs sm:text-sm mt-1 line-clamp-2">{activity.description}</p>
                )}
              </div>

              {/* Current Ticket Status */}
              {activity.ticket && (
                <div className="bg-[#AEBFC3]/10 rounded-lg p-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#5D6E73]">Ticket Status:</span>
                    <Badge variant="outline" className="text-xs bg-[#96AEC2]/10 text-[#546A7A]">
                      {activity.ticket.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>
              )}

              {/* Duration and Location */}
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <Timer className="h-3 w-3 flex-shrink-0 text-[#AEBFC3]0" />
                  <span className="font-medium text-xs text-[#AEBFC3]0">{formatDuration(activity.startTime)}</span>
                </div>
                {activity.location && (
                  <div className="flex items-start gap-1">
                    <MapPin className="h-3 w-3 flex-shrink-0 text-[#AEBFC3]0 mt-0.5" />
                    <span className="text-xs text-[#5D6E73] break-words leading-relaxed">{activity.location}</span>
                  </div>
                )}
              </div>

              {/* Action Buttons - Mobile Optimized */}
              <div className="flex gap-2">
                {/* Update Status button for TICKET_WORK activities */}
                {activity.activityType === 'TICKET_WORK' && activity.ticketId && currentStage !== 'CLOSED_PENDING' && currentStage !== 'CLOSED' && currentStage !== 'RESOLVED' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelectedActivity(activity);
                      setShowStatusDialog(true);
                    }}
                    disabled={isUpdatingStage}
                    className="flex-1 bg-[#6F8A9D] hover:bg-[#546A7A] disabled:bg-[#6F8A9D] disabled:cursor-not-allowed text-xs font-semibold h-9 active:scale-95 transition-transform touch-manipulation"
                  >
                    {isUpdatingStage ? (
                      <>
                        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      <>
                        <Settings className="h-3 w-3 mr-1" />
                        Update Status
                      </>
                    )}
                  </Button>
                )}

                {/* Update Stage button for non-TICKET_WORK activities (excluding WORK_FROM_HOME) */}
                {activity.activityType !== 'TICKET_WORK' && activity.activityType !== 'WORK_FROM_HOME' && currentStage !== 'COMPLETED' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelectedActivity(activity);
                      setStageExpenseDraft(
                        createInitialInlineExpenseDraft(
                          buildActivityExpenseContext(activity),
                          'SKIP'
                        )
                      );
                      setShowStageDialog(true);
                    }}
                    disabled={isUpdatingStage}
                    className="flex-1 bg-[#546A7A] hover:bg-[#546A7A] disabled:bg-[#6F8A9D] disabled:cursor-not-allowed text-xs font-semibold h-9 active:scale-95 transition-transform touch-manipulation"
                  >
                    {isUpdatingStage ? (
                      <>
                        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      <>
                        <ArrowRight className="h-3 w-3 mr-1" />
                        Update Stage
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* Ticket Status Change Dialog */}
      <StatusChangeDialog
        isOpen={showStatusDialog}
        currentStatus={selectedActivity?.ticket?.status as TicketStatusType || 'IN_PROGRESS'}
        ticketId={selectedActivity?.ticketId}
        activityLogId={selectedActivity?.id}
        activityScheduleId={selectedActivity?.activityScheduleId}
        userRole={UserRole.SERVICE_PERSON}
        ticketSummary={selectedActivity?.ticket ? {
          ticketNumber: selectedActivity.ticket.ticketNumber,
          customerId: selectedActivity.ticket.customer?.id,
          customerName: selectedActivity.ticket.customer?.companyName,
          assetId: selectedActivity.ticket.asset?.id,
          machineNo: selectedActivity.ticket.asset?.serialNo,
          poSoNo: selectedActivity.ticket.poNumber,
          zone: selectedActivity.activitySchedule?.zone?.name,
          location: selectedActivity.location || selectedActivity.ticket.customer?.address,
          linkedExpensesCount: selectedActivity.expenseClaims?.length || 0,
          expenseResolutionStatus: selectedActivity.ticket.expenseResolutionStatus,
        } : undefined}
        onClose={() => {
          setShowStatusDialog(false);
          setSelectedActivity(null);
          onActivityChange?.();
        }}
        onStatusChange={handleStatusChange}
      />

      {/* Activity Stage Update Dialog - Clean Modern Design */}
      <Dialog open={showStageDialog} onOpenChange={(open) => !open && setShowStageDialog(false)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto mx-3">
          <DialogHeader className="pb-4 border-b">
            <DialogTitle className="flex items-center gap-3 text-xl font-bold text-[#546A7A]">
              <div className="flex items-center justify-center w-10 h-10 rounded-full bg-[#6F8A9D]/20">
                <Activity className="h-5 w-5 text-[#546A7A]" />
              </div>
              Update Stage
            </DialogTitle>
            <DialogDescription className="text-[#AEBFC3]0 mt-1">
              Move your activity to the next stage
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-4">
            {/* Current Stage Display */}
            <div className="flex items-center gap-4 p-4 bg-[#AEBFC3]/10 rounded-lg border border-[#AEBFC3]/30">
              <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-white border border-[#92A2A5] shadow-sm">
                <span className="text-2xl">{STAGE_DEFINITIONS[getCurrentStage(selectedActivity || {} as Activity)]?.icon}</span>
              </div>
              <div>
                <p className="text-xs font-medium text-[#AEBFC3]0 uppercase tracking-wide">Current Stage</p>
                <p className="text-lg font-semibold text-[#546A7A]">
                  {STAGE_DEFINITIONS[getCurrentStage(selectedActivity || {} as Activity)]?.label}
                </p>
              </div>
            </div>

            {/* Stage Selection */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-[#546A7A]">
                Select Next Stage <span className="text-[#E17F70]">*</span>
              </label>
              <Select
                value={selectedStage}
                onValueChange={(nextStage) => {
                  setSelectedStage(nextStage);
                  const nextIsStart =
                    nextStage === 'TRAVELING' ||
                    (!selectedActivityHasTravelStage && nextStage === 'WORK_IN_PROGRESS');
                  setStageExpenseDraft((prev) => {
                    if (prev.existingDraftId) return prev;
                    return {
                      ...prev,
                      mode: nextIsStart ? 'ADD_NOW' : prev.mode === 'ADD_NOW' ? 'ADD_NOW' : 'SKIP',
                    };
                  });
                }}
              >
                <SelectTrigger className="h-12 bg-white border border-[#92A2A5] rounded-lg hover:border-[#6F8A9D] focus:border-[#6F8A9D] focus:ring-2 focus:ring-purple-100 transition-colors">
                  <SelectValue placeholder="Choose stage..." />
                </SelectTrigger>
                <SelectContent className="rounded-lg shadow-lg border border-[#92A2A5]">
                  {getNextAvailableStages(selectedActivity || {} as Activity).map((stage) => (
                    <SelectItem key={stage} value={stage} className="py-3 cursor-pointer hover:bg-[#6F8A9D]/10 focus:bg-[#6F8A9D]/10">
                      <div className="flex items-center gap-3">
                        <span className="text-xl">{STAGE_DEFINITIONS[stage]?.icon}</span>
                        <span className="font-medium text-[#546A7A]">{STAGE_DEFINITIONS[stage]?.label || stage}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Notes Input */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-[#546A7A]">Notes (Optional)</label>
              <Textarea
                value={stageNotes}
                onChange={(e) => setStageNotes(e.target.value)}
                placeholder="Add any notes about this stage..."
                rows={3}
                className="resize-none bg-white border border-[#92A2A5] rounded-lg focus:border-[#6F8A9D] focus:ring-2 focus:ring-purple-100 transition-colors"
              />
            </div>

            {/* Location Capture */}
            {selectedStage && (
              <EnhancedLocationCapture
                onLocationCapture={handleEnhancedLocationCapture}
                previousLocation={selectedActivity ? {
                  latitude: selectedActivity.latitude || 0,
                  longitude: selectedActivity.longitude || 0,
                  accuracy: 100,
                  timestamp: new Date(selectedActivity.startTime).getTime(),
                  source: 'gps' as const,
                  address: selectedActivity.location || `${selectedActivity.latitude || 0}, ${selectedActivity.longitude || 0}`
                } : undefined}
                required={true}
                enableJumpDetection={true}
              />
            )}

            {/* Photo Capture */}
            {selectedStage && requiresPhoto(selectedStage) && (
              <PhotoCapture
                onPhotoCapture={handlePhotoCapture}
                maxPhotos={1}
                required={true}
                label="Verification Photos"
                description="Take photos to verify your progress"
              />
            )}

            {/* Selected Stage Preview */}
            {selectedStage && (
              <div className="flex items-center gap-4 p-4 bg-[#6F8A9D]/10 rounded-lg border border-[#6F8A9D]/30">
                <div className="flex items-center justify-center w-10 h-10 rounded-full bg-[#546A7A]">
                  <ArrowRight className="h-5 w-5 text-white" />
                </div>
                <div className="flex-1">
                  <p className="text-xs font-medium text-[#546A7A] uppercase tracking-wide">Moving to</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xl">{STAGE_DEFINITIONS[selectedStage]?.icon}</span>
                    <span className="text-lg font-semibold text-[#546A7A]">
                      {STAGE_DEFINITIONS[selectedStage]?.label}
                    </span>
                  </div>
                </div>
              </div>
            )}
            {/* Inline Expense Fields on Travel / Onsite Start (or completing a saved Draft) */}
            {selectedStage && isFieldActivityEligible && stageHasCompletedResolution && (
              <LinkedExpenseSummaryBadge
                submittedClaims={stageSubmittedClaims}
                expenseResolutionStatus={selectedActivity?.expenseResolutionStatus}
              />
            )}

            {shouldRenderStageExpenseForm && (
              <InlineStatusExpenseFields
                value={stageExpenseDraft}
                onChange={setStageExpenseDraft}
                context={stageExpenseContext}
                allowSkip={!isStageExpenseStart && !stageDraftClaim}
                allowDraftAtStart={isStageExpenseStart}
                isCompletingDraft={Boolean(stageDraftClaim)}
                capturedLocation={enhancedStageLocation}
                linkedCount={stageSubmittedClaims.length || selectedActivity?.expenseClaims?.length || 0}
                disabled={isUpdatingStage}
              />
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 pt-4 border-t">
            <Button
              variant="outline"
              onClick={() => {
                setShowStageDialog(false);
                setSelectedActivity(null);
                setSelectedStage('');
                setStageNotes('');
                setStageLocation(null);
                setEnhancedStageLocation(null);
                setCapturedPhotos([]);
                setStageExpenseDraft(createInitialInlineExpenseDraft({}, 'SKIP'));
              }}
              disabled={isUpdatingStage}
              className="flex-1 h-11 font-medium"
            >
              Cancel
            </Button>
            <Button
              onClick={handleStageUpdate}
              disabled={
                !selectedStage ||
                isUpdatingStage ||
                (requiresLocation(selectedStage) && !enhancedStageLocation) ||
                (requiresPhoto(selectedStage) && capturedPhotos.length === 0)
              }
              className="flex-1 h-11 bg-[#546A7A] hover:bg-[#546A7A] font-medium disabled:bg-[#92A2A5] disabled:cursor-not-allowed transition-colors"
            >
              {isUpdatingStage ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <CheckCircle className="h-4 w-4 mr-2" />
                  Update Stage
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Report Upload Dialog */}
      <Dialog open={showReportDialog} onOpenChange={(open) => {
        if (!open) {
          setShowReportDialog(false);
          setPendingStageData(null);
          setSelectedActivity(null);
        }
      }}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto mx-3">
          <DialogHeader>
            <DialogTitle>Upload Activity Report</DialogTitle>
            <DialogDescription>
              {pendingStageData?.stage === 'CLOSED_PENDING'
                ? 'Upload a closure report (optional) or skip to proceed without a report'
                : 'Upload completion report before marking activity as completed'}
            </DialogDescription>
          </DialogHeader>
          {selectedActivity && pendingStageData && (
            <ReportUpload
              activityId={selectedActivity.id}
              activityType={selectedActivity.activityType}
              reportType={
                pendingStageData.stage === 'CLOSED_PENDING' ? 'CLOSURE' : 'COMPLETION'
              }
              required={pendingStageData.stage !== 'CLOSED_PENDING'}
              onSuccess={handleReportUploadSuccess}
              onCancel={() => {
                setShowReportDialog(false);
                setPendingStageData(null);
                setShowStageDialog(true);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
