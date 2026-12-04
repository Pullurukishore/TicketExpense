'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  MapPin,
  Clock,
  CheckCircle,
  Navigation,
  Loader2,
  Camera,
  Building2,
  Wrench,
  Receipt,
  MessageSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';
import { apiClient } from '@/lib/api/api-client';
import { StatusBadge } from '@/components/tickets/StatusBadge';
import { PriorityBadge } from '@/components/tickets/PriorityBadge';
import EnhancedLocationCapture from '@/components/activity/EnhancedLocationCapture';
import { LocationData } from '@/hooks/useEnhancedLocation';
import PhotoCapture, { CapturedPhoto } from '@/components/photo/PhotoCapture';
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

const STATUS_OPTIONS = [
  {
    key: 'start_work',
    label: 'Start Work',
    status: 'IN_PROGRESS',
    icon: '🔧',
    description: 'Begin working on this ticket',
    requiresLocation: false,
    requiresComment: false,
    requiresPhoto: false,
  },
  {
    key: 'travel_to_site',
    label: 'Travel to Site',
    status: 'ONSITE_VISIT_STARTED',
    icon: '🚗',
    description: 'Traveling to customer location',
    requiresLocation: true,
    requiresComment: false,
    requiresPhoto: false,
  },
  {
    key: 'arrived_onsite',
    label: 'Arrived at Site',
    status: 'ONSITE_VISIT_REACHED',
    icon: '📍',
    description: 'Reached customer location',
    requiresLocation: true,
    requiresComment: false,
    requiresPhoto: true,
  },
  {
    key: 'working_onsite',
    label: 'Working Onsite',
    status: 'ONSITE_VISIT_IN_PROGRESS',
    icon: '🔨',
    description: 'Currently working at customer site',
    requiresLocation: true,
    requiresComment: false,
    requiresPhoto: false,
  },
  {
    key: 'complete_work',
    label: 'Complete Work',
    status: 'ONSITE_VISIT_RESOLVED',
    icon: '✅',
    description: 'Work completed at customer site',
    requiresLocation: true,
    requiresComment: true,
    requiresPhoto: false,
  },
  {
    key: 'resolve_ticket',
    label: 'Resolve Ticket',
    status: 'RESOLVED',
    icon: '🎯',
    description: 'Mark ticket as fully resolved',
    requiresLocation: false,
    requiresComment: true,
    requiresPhoto: false,
  },
  {
    key: 'pause_work',
    label: 'Pause Work',
    status: 'ASSIGNED',
    icon: '⏸️',
    description: 'Temporarily pause work on this ticket',
    requiresLocation: false,
    requiresComment: false,
    requiresPhoto: false,
  },
  {
    key: 'wait_customer',
    label: 'Waiting for Customer',
    status: 'WAITING_CUSTOMER',
    icon: '⏳',
    description: 'Waiting for customer response or availability',
    requiresLocation: false,
    requiresComment: true,
    requiresPhoto: false,
  },
];

export default function ServicePersonTicketStatusPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const ticketId = params?.id ? String(params.id) : '';
  const fromParam = searchParams.get('from');
  const activityLogIdParam = searchParams.get('activityLogId');
  const activityScheduleIdParam = searchParams.get('activityScheduleId');
  const preselectedStatusParam = searchParams.get('status');

  const returnPath = useMemo(() => {
    if (fromParam === 'dashboard') return '/service-person/dashboard';
    if (fromParam === 'tickets') return '/service-person/tickets';
    return `/service-person/tickets/${ticketId}`;
  }, [fromParam, ticketId]);

  const [ticket, setTicket] = useState<any | null>(null);
  const [loadingTicket, setLoadingTicket] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState<string | null>(() => {
    if (!preselectedStatusParam) return null;
    const match = STATUS_OPTIONS.find(
      (opt) => opt.key === preselectedStatusParam || opt.status === preselectedStatusParam
    );
    return match ? match.key : null;
  });
  const [comment, setComment] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [capturedLocation, setCapturedLocation] = useState<LocationData | null>(null);
  const [editingLocation, setEditingLocation] = useState(true);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [expenseDraft, setExpenseDraft] = useState<InlineExpenseDraftState>(() =>
    createInitialInlineExpenseDraft({}, 'SKIP')
  );

  useEffect(() => {
    if (!ticketId) return;
    let cancelled = false;
    setLoadingTicket(true);
    apiClient
      .get(`/tickets/${ticketId}`)
      .then((res: any) => {
        if (cancelled) return;
        const data = res?.data || res;
        setTicket(data || null);
      })
      .catch(() => {
        if (!cancelled) {
          toast({
            title: 'Error',
            description: 'Failed to load ticket details',
            variant: 'destructive',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTicket(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ticketId]);

  const { draftClaim, submittedClaims } = useLinkedWorkExpenseState({
    isOpen: Boolean(ticket?.id),
    ticketId: ticket?.id,
  });

  const selectedOption = STATUS_OPTIONS.find((opt) => opt.key === selectedStatus);
  const isOnsiteStart = selectedOption?.status === 'ONSITE_VISIT_STARTED';
  const isArrivalOrCompletion = Boolean(
    selectedOption && ['ONSITE_VISIT_REACHED', 'ONSITE_VISIT_RESOLVED', 'RESOLVED'].includes(selectedOption.status)
  );
  const hasCompletedResolution =
    submittedClaims.length > 0 || ticket?.expenseResolutionStatus === 'NO_EXPENSE';
  const shouldRenderInlineExpenseForm = Boolean(
    selectedOption &&
      ((isOnsiteStart && !hasCompletedResolution) ||
        (isArrivalOrCompletion && (Boolean(draftClaim) || !hasCompletedResolution)))
  );

  const expenseContext: WorkExpenseContext = useMemo(
    () => ({
      ticketId: ticket?.id,
      ticketNo: ticket ? String(ticket.ticketNumber ?? ticket.id) : undefined,
      activityLogId: activityLogIdParam ? Number(activityLogIdParam) : undefined,
      activityScheduleId: activityScheduleIdParam ? Number(activityScheduleIdParam) : undefined,
      customerId: ticket?.customer?.id,
      customerName: ticket?.customer?.companyName,
      assetId: ticket?.asset?.id,
      machineNo:
        ticket?.asset?.serialNo ||
        (ticket?.asset?.serialNumber && ticket.asset.serialNumber !== 'N/A'
          ? ticket.asset.serialNumber
          : undefined),
      poSoNo: ticket?.poNumber,
      zone: ticket?.zone?.name,
      location: ticket?.customer?.address || ticket?.asset?.location,
      toLocation: ticket?.customer?.address || ticket?.asset?.location,
      purpose:
        ticket?.callType === 'UNDER_MAINTENANCE_CONTRACT'
          ? 'Preventive Maintenance (AMC)'
          : 'Breakdown Maintenance',
    }),
    [ticket, activityLogIdParam, activityScheduleIdParam]
  );

  useEffect(() => {
    if (!ticket?.id) return;
    setExpenseDraft(
      createInitialInlineExpenseDraft(
        expenseContext,
        isOnsiteStart && !hasCompletedResolution ? 'ADD_NOW' : 'SKIP',
        capturedLocation
      )
    );
  }, [ticket?.id]);

  useEffect(() => {
    if (!ticket?.id || !draftClaim) return;
    setExpenseDraft((prev) =>
      prev.existingDraftId === draftClaim.id
        ? prev
        : draftStateFromExistingClaim(draftClaim, expenseContext, capturedLocation)
    );
  }, [ticket?.id, draftClaim?.id]);

  const handleStatusSelect = (statusKey: string) => {
    const option = STATUS_OPTIONS.find((opt) => opt.key === statusKey);
    const nextIsOnsiteStart = option?.status === 'ONSITE_VISIT_STARTED';
    setSelectedStatus(statusKey);
    if (option?.requiresLocation && !capturedLocation) {
      setEditingLocation(true);
    }
    setExpenseDraft((prev) => {
      if (prev.existingDraftId) return prev;
      return {
        ...prev,
        mode: nextIsOnsiteStart ? 'ADD_NOW' : prev.mode === 'ADD_NOW' ? 'ADD_NOW' : 'SKIP',
      };
    });
  };

  const handleLocationCapture = (location: LocationData) => {
    setCapturedLocation(location);
    setEditingLocation(false);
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

    toast({
      title: 'Location Captured',
      description: `Location accuracy: ±${Math.round(location.accuracy || 0)}m`,
    });
  };

  const handleSubmit = async () => {
    if (!ticket || !selectedOption) return;

    if (selectedOption.requiresComment && !comment.trim()) {
      toast({
        title: 'Comment Required',
        description: 'Please add a comment for this status change.',
        variant: 'destructive',
      });
      return;
    }

    if (selectedOption.requiresLocation && !capturedLocation) {
      setEditingLocation(true);
      toast({
        title: 'Location Required',
        description: 'Please capture your current GPS or manual location before submitting.',
        variant: 'destructive',
      });
      return;
    }

    if (selectedOption.requiresPhoto && capturedPhotos.length === 0) {
      toast({
        title: 'Photo Required',
        description: 'Photo verification is required for this status change. Please take at least one photo.',
        variant: 'destructive',
      });
      return;
    }

    if (shouldRenderInlineExpenseForm) {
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

    setIsUpdating(true);
    try {
      const requestData: any = {
        status: selectedOption.status,
        comments: comment.trim() || undefined,
      };

      if (capturedLocation) {
        requestData.location = {
          latitude: capturedLocation.latitude,
          longitude: capturedLocation.longitude,
          address: capturedLocation.address,
          accuracy: capturedLocation.accuracy,
          timestamp: new Date(capturedLocation.timestamp).toISOString(),
          source: capturedLocation.source || 'gps',
        };
      }

      if (capturedPhotos.length > 0) {
        requestData.photos = {
          photos: capturedPhotos,
          timestamp: new Date().toISOString(),
        };
      }

      const response = await apiClient.patch(`/tickets/${ticket.id}/status`, requestData);
      if (response.data || (response as any).success || response) {
        let claimNote = '';
        if (shouldRenderInlineExpenseForm) {
          try {
            const { createdClaim } = await submitInlineExpenseDraft({
              draft: expenseDraft,
              context: expenseContext,
              fallbackLocation: capturedLocation?.address,
            });
            if (createdClaim) {
              claimNote =
                createdClaim.status === 'DRAFT'
                  ? ` & saved draft expense ${createdClaim.claimNumber}`
                  : ` & linked expense ${createdClaim.claimNumber}`;
            }
          } catch (expErr: any) {
            toast({
              title: 'Status Updated (Expense Save Failed)',
              description: expErr?.response?.data?.error || 'Status updated, but expense could not be saved.',
              variant: 'destructive',
            });
          }
        }

        toast({
          title: 'Status Updated',
          description: `Ticket status changed to ${selectedOption.label}${claimNote}`,
        });

        router.push(returnPath);
        router.refresh();
      }
    } catch (error: any) {
      toast({
        title: 'Update Failed',
        description: error?.response?.data?.message || 'Failed to update ticket status',
        variant: 'destructive',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  if (loadingTicket) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-[#546A7A]">
          <Loader2 className="h-8 w-8 animate-spin" />
          <p className="text-sm font-medium">Loading ticket status workspace...</p>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="max-w-3xl mx-auto p-6 text-center space-y-4">
        <p className="text-[#5D6E73]">Ticket not found.</p>
        <Link href="/service-person/dashboard">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#AEBFC3]/10 pb-24">
      <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Header Bar */}
        <div className="rounded-2xl bg-gradient-to-r from-[#546A7A] via-[#6F8A9D] to-[#4F6A64] p-5 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => router.push(returnPath)}
                className="bg-white/20 hover:bg-white/30 text-white border-0 shrink-0"
              >
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold bg-white/20 px-2 py-0.5 rounded">
                    #{ticket.ticketNumber ?? ticket.id}
                  </span>
                  <h1 className="text-lg sm:text-xl font-bold truncate">Update Ticket Status</h1>
                </div>
                <p className="text-xs sm:text-sm text-white/85 truncate mt-0.5">{ticket.title}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-white/90">
            <div className="flex items-center gap-1.5 truncate">
              <Building2 className="h-3.5 w-3.5 shrink-0 text-white/75" />
              <span className="truncate">{ticket.customer?.companyName || 'N/A'}</span>
            </div>
            <div className="flex items-center gap-1.5 truncate">
              <Wrench className="h-3.5 w-3.5 shrink-0 text-white/75" />
              <span className="truncate">
                {ticket.asset?.model || 'Asset N/A'}
                {ticket.asset?.serialNo ? ` • S/N: ${ticket.asset.serialNo}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-1.5 truncate">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-white/75" />
              <span className="truncate">{ticket.customer?.address || ticket.asset?.location || 'Address N/A'}</span>
            </div>
          </div>
        </div>

        {/* Step 1: Status Selection Grid */}
        <Card className="border-[#AEBFC3]/50 shadow-sm bg-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold text-[#546A7A] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#546A7A] text-white text-xs flex items-center justify-center">
                1
              </span>
              Select New Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {STATUS_OPTIONS.map((option) => {
                const isSelected = selectedStatus === option.key;
                const isCurrent = ticket.status === option.status;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => handleStatusSelect(option.key)}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                      isSelected
                        ? 'border-[#546A7A] bg-[#96AEC2]/15 shadow-sm'
                        : 'border-[#AEBFC3]/60 hover:border-[#6F8A9D] hover:bg-[#AEBFC3]/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">{option.icon}</span>
                        <span className="font-semibold text-sm text-[#546A7A]">{option.label}</span>
                      </div>
                      {isCurrent && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          Current
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-[#5D6E73] leading-snug">{option.description}</p>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-medium">
                      {option.requiresLocation && (
                        <span className="px-1.5 py-0.5 rounded bg-[#96AEC2]/20 text-[#546A7A]">
                          📍 Location
                        </span>
                      )}
                      {option.requiresPhoto && (
                        <span className="px-1.5 py-0.5 rounded bg-[#96AEC2]/20 text-[#546A7A]">
                          📷 Photo
                        </span>
                      )}
                      {option.requiresComment && (
                        <span className="px-1.5 py-0.5 rounded bg-[#CE9F6B]/20 text-[#976E44]">
                          💬 Comment
                        </span>
                      )}
                      {option.status === 'ONSITE_VISIT_STARTED' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#82A094]/20 text-[#4F6A64]">
                          🧾 Expense
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Step 2: Inline Location Capture (if required) */}
        {selectedOption && selectedOption.requiresLocation && (
          <Card className="border-[#AEBFC3]/50 shadow-sm bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold text-[#546A7A] flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#6F8A9D]" />
                Location Verification <span className="text-[#E17F70]">*</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {capturedLocation && !editingLocation ? (
                <div className="bg-[#A2B9AF]/10 border border-[#A2B9AF] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <CheckCircle className="h-4 w-4 text-[#4F6A64]" />
                      <span className="text-sm font-semibold text-[#4F6A64]">Location Captured</span>
                      <Badge variant="outline" className="text-[11px] text-[#4F6A64] border-[#82A094]">
                        Accuracy: ±{Math.round(capturedLocation.accuracy || 0)}m
                      </Badge>
                    </div>
                    <p className="text-xs text-[#4F6A64] break-words">{capturedLocation.address}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingLocation(true)}
                    className="text-xs border-[#82A094] text-[#4F6A64]"
                  >
                    <Navigation className="h-3.5 w-3.5 mr-1.5" />
                    Change Location
                  </Button>
                </div>
              ) : (
                <EnhancedLocationCapture
                  onLocationCapture={handleLocationCapture}
                  required={true}
                  enableJumpDetection={true}
                  autoCapture={true}
                />
              )}
            </CardContent>
          </Card>
        )}

        {/* Step 3: Photo Verification (if required) */}
        {selectedOption && selectedOption.requiresPhoto && (
          <Card className="border-[#AEBFC3]/50 shadow-sm bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold text-[#546A7A] flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#6F8A9D]" />
                Onsite Verification Photo <span className="text-[#E17F70]">*</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PhotoCapture
                onPhotoCapture={setCapturedPhotos}
                maxPhotos={1}
                required={true}
                label="Onsite Verification Photos"
                description="Take photos to verify your presence at the customer location"
              />
            </CardContent>
          </Card>
        )}

        {/* Step 4: Comment & Notes */}
        {selectedOption && (
          <Card className="border-[#AEBFC3]/50 shadow-sm bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold text-[#546A7A] flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#6F8A9D]" />
                Comment / Notes {selectedOption.requiresComment && <span className="text-[#E17F70]">*</span>}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={`Add details about ${selectedOption.label.toLowerCase()}...`}
                rows={3}
                className="w-full"
              />
            </CardContent>
          </Card>
        )}

        {/* Step 5: Onsite Expense Capture (Full-page spacious InlineMileageMap / Direct Fare) */}
        {selectedOption && hasCompletedResolution && (
          <LinkedExpenseSummaryBadge
            submittedClaims={submittedClaims}
            expenseResolutionStatus={ticket?.expenseResolutionStatus}
          />
        )}

        {shouldRenderInlineExpenseForm && (
          <Card className="border-[#AEBFC3]/50 shadow-sm bg-white">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-bold text-[#546A7A] flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#6F8A9D]" />
                {draftClaim ? 'Complete Linked Draft Expense' : 'Onsite Expense Details'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <InlineStatusExpenseFields
                value={expenseDraft}
                onChange={setExpenseDraft}
                context={expenseContext}
                allowSkip={!isOnsiteStart && !draftClaim}
                allowDraftAtStart={isOnsiteStart}
                isCompletingDraft={Boolean(draftClaim)}
                capturedLocation={capturedLocation}
                linkedCount={submittedClaims.length || ticket._count?.expenseClaims || 0}
                compactMap={false}
                disabled={isUpdating}
              />
            </CardContent>
          </Card>
        )}

        {/* Footer Action Bar */}
        <div className="sticky bottom-3 z-20 rounded-2xl bg-white/95 backdrop-blur border border-[#AEBFC3]/70 shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#5D6E73]">
            {selectedOption ? (
              <span>
                Selected: <strong className="text-[#546A7A]">{selectedOption.label}</strong>
              </span>
            ) : (
              <span>Select a new status above to continue.</span>
            )}
          </div>
          <div className="flex items-center gap-3 ml-auto">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(returnPath)}
              disabled={isUpdating}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={!selectedStatus || isUpdating}
              className="bg-[#546A7A] hover:bg-[#4F6A64] text-white min-w-[150px]"
            >
              {isUpdating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Update Status
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
