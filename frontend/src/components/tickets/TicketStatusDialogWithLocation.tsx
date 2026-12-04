'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { 
  MapPin, 
  MessageSquare, 
  Clock, 
  CheckCircle, 
  AlertTriangle,
  Navigation,
  X,
  Loader2,
  Camera
} from 'lucide-react';
import { apiClient } from '@/lib/api/api-client';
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

interface Ticket {
  id: number;
  ticketNumber?: number;
  poNumber?: string;
  zone?: {
    id?: number;
    name: string;
  };
  expenseResolutionStatus?: string;
  title: string;
  status: string;
  priority: string;
  customer?: {
    id?: number;
    companyName: string;
    address?: string;
  };
  asset?: {
    id?: number;
    serialNo?: string;
    serialNumber: string;
    model: string;
  };
  _count?: {
    expenseClaims?: number;
  };
}

interface TicketStatusDialogWithLocationProps {
  ticket: Ticket | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdate: () => void;
  accuracyThreshold?: number; // Default 50m for ticket status changes
}

// Status options for service persons with location requirements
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
    color: 'bg-[#96AEC2]/20 text-[#546A7A]'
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
    color: 'bg-[#CE9F6B]/20 text-[#976E44]'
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
    color: 'bg-[#CE9F6B]/20 text-[#976E44]'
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
    color: 'bg-[#6F8A9D]/20 text-[#546A7A]'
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
    color: 'bg-[#A2B9AF]/20 text-[#4F6A64]'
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
    color: 'bg-[#A2B9AF]/20 text-[#4F6A64]'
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
    color: 'bg-[#AEBFC3]/20 text-[#546A7A]'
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
    color: 'bg-[#CE9F6B]/20 text-[#976E44]'
  }
];

export function TicketStatusDialogWithLocation({
  ticket,
  isOpen,
  onClose,
  onStatusUpdate,
  accuracyThreshold = 50
}: TicketStatusDialogWithLocationProps) {
  const [selectedStatus, setSelectedStatus] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [showLocationCapture, setShowLocationCapture] = useState(false);
  const [capturedLocation, setCapturedLocation] = useState<LocationData | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [expenseDraft, setExpenseDraft] = useState<InlineExpenseDraftState>(() =>
    createInitialInlineExpenseDraft({}, 'SKIP')
  );
  const { toast } = useToast();

  const { draftClaim, submittedClaims } = useLinkedWorkExpenseState({
    isOpen,
    ticketId: ticket?.id,
  });

  const selectedOption = STATUS_OPTIONS.find(opt => opt.key === selectedStatus);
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
      location: ticket?.customer?.address,
      toLocation: ticket?.customer?.address,
      purpose: 'Breakdown Maintenance',
    }),
    [ticket]
  );

  useEffect(() => {
    if (!isOpen || !ticket) return;
    setExpenseDraft(createInitialInlineExpenseDraft(expenseContext, 'SKIP', capturedLocation));
  }, [isOpen, ticket?.id]);

  useEffect(() => {
    if (!isOpen || !ticket || !draftClaim) return;
    setExpenseDraft((prev) =>
      prev.existingDraftId === draftClaim.id
        ? prev
        : draftStateFromExistingClaim(draftClaim, expenseContext, capturedLocation)
    );
  }, [isOpen, ticket?.id, draftClaim?.id]);

  const handleStatusSelect = (statusKey: string) => {
    const option = STATUS_OPTIONS.find(opt => opt.key === statusKey);
    const nextIsOnsiteStart = option?.status === 'ONSITE_VISIT_STARTED';
    setSelectedStatus(statusKey);
    setExpenseDraft((prev) => {
      if (prev.existingDraftId) return prev;
      return {
        ...prev,
        mode: nextIsOnsiteStart ? 'ADD_NOW' : prev.mode === 'ADD_NOW' ? 'ADD_NOW' : 'SKIP',
      };
    });

    // If location is required and not captured, show location capture
    if (option?.requiresLocation && !capturedLocation) {
      setShowLocationCapture(true);
    }
  };

  const handleLocationCapture = (location: LocationData) => {
    setCapturedLocation(location);
    setShowLocationCapture(false);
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

  const handleLocationError = (error: string) => {
    toast({
      title: 'Location Error',
      description: error,
      variant: 'destructive',
    });
  };

  const handlePhotoCapture = (photos: CapturedPhoto[]) => {
    setCapturedPhotos(photos);
  };

  // Check if status requires photo capture
  const requiresPhoto = (statusKey: string): boolean => {
    const option = STATUS_OPTIONS.find(opt => opt.key === statusKey);
    return option?.requiresPhoto || false;
  };

  const handleSubmit = async () => {
    if (!ticket || !selectedOption) return;

    // Validate required fields
    if (selectedOption.requiresComment && !comment.trim()) {
      toast({
        title: 'Comment Required',
        description: 'Please add a comment for this status change.',
        variant: 'destructive',
      });
      return;
    }

    if (selectedOption.requiresLocation && !capturedLocation) {
      setShowLocationCapture(true);
      return;
    }

    // Check if photo is required but not captured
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
        comments: comment.trim() || undefined
      };

      // Add location data if available
      if (capturedLocation) {
        requestData.location = {
          latitude: capturedLocation.latitude,
          longitude: capturedLocation.longitude,
          address: capturedLocation.address,
          accuracy: capturedLocation.accuracy,
          timestamp: new Date(capturedLocation.timestamp).toISOString(),
          source: capturedLocation.source || 'gps'
        };
      }

      // Add photo data if available
      if (capturedPhotos.length > 0) {
        requestData.photos = {
          photos: capturedPhotos,
          timestamp: new Date().toISOString()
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

        // Reset form
        setSelectedStatus(null);
        setComment('');
        setCapturedLocation(null);
        setCapturedPhotos([]);
        setExpenseDraft(createInitialInlineExpenseDraft(expenseContext, 'SKIP'));

        onClose();
        await onStatusUpdate();
      }
    } catch (error: any) {
      toast({
        title: 'Update Failed',
        description: error.response?.data?.message || 'Failed to update ticket status',
        variant: 'destructive',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleClose = () => {
    setSelectedStatus(null);
    setComment('');
    setCapturedLocation(null);
    setCapturedPhotos([]);
    setShowLocationCapture(false);
    setExpenseDraft(createInitialInlineExpenseDraft(expenseContext, 'SKIP'));
    onClose();
  };

  if (!ticket) return null;

  return (
    <>
      {/* Location Capture Modal */}
      {showLocationCapture && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="h-14 w-14 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-white font-bold text-lg">
                  #{ticket.ticketNumber ?? ticket.id}
                </div>
                <h2 className="text-xl font-semibold text-[#546A7A]">
                  Location Required for {selectedOption?.label}
                </h2>
                <button
                  onClick={() => setShowLocationCapture(false)}
                  className="text-[#979796] hover:text-[#5D6E73]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-[#5D6E73] mb-6">
                This status change requires your location to track field service activities.
              </p>
              <EnhancedLocationCapture
                onLocationCapture={handleLocationCapture}
                required={true}
                enableJumpDetection={true}
                autoCapture={true}
                className=""
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Status Dialog */}
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center space-x-2">
              <span>Update Ticket Status</span>
              <Badge variant="outline" className="ml-2">
                #{ticket.ticketNumber ?? ticket.id}
              </Badge>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-6">
            {/* Ticket Info */}
            <div className="bg-[#AEBFC3]/10 rounded-lg p-4">
              <h3 className="font-medium text-[#546A7A] mb-2">{ticket.title}</h3>
              <div className="grid grid-cols-2 gap-4 text-sm text-[#5D6E73]">
                <div>
                  <span className="font-medium">Customer:</span> {ticket.customer?.companyName || 'N/A'}
                </div>
                <div>
                  <span className="font-medium">Asset:</span> {ticket.asset?.model || 'N/A'}
                </div>
                <div>
                  <span className="font-medium">Current Status:</span> 
                  <Badge variant="outline" className="ml-1">{ticket.status}</Badge>
                </div>
                <div>
                  <span className="font-medium">Priority:</span> 
                  <Badge variant="outline" className="ml-1">{ticket.priority}</Badge>
                </div>
              </div>
            </div>

            {/* Status Options */}
            <div>
              <h4 className="font-medium text-[#546A7A] mb-3">Select New Status</h4>
              <div className="grid grid-cols-2 gap-3">
                {STATUS_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    onClick={() => handleStatusSelect(option.key)}
                    className={`p-3 rounded-lg border-2 text-left transition-all duration-200 ${
                      selectedStatus === option.key
                        ? 'border-[#6F8A9D] bg-[#96AEC2]/10'
                        : 'border-[#92A2A5] hover:border-[#92A2A5] hover:bg-[#AEBFC3]/10'
                    }`}
                  >
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="text-lg">{option.icon}</span>
                      <span className="font-medium text-sm">{option.label}</span>
                      {option.requiresLocation && (
                        <MapPin className="h-3 w-3 text-[#6F8A9D]" />
                      )}
                      {option.requiresPhoto && (
                        <Camera className="h-3 w-3 text-[#6F8A9D]" />
                      )}
                    </div>
                    <p className="text-xs text-[#5D6E73]">{option.description}</p>
                      {option.requiresLocation && (
                        <p className="text-xs text-[#546A7A] mt-1">📍 Location required</p>
                      )}
                      {option.requiresPhoto && (
                        <p className="text-xs text-[#546A7A] mt-1">📷 Photo required</p>
                      )}
                      {option.requiresComment && (
                        <p className="text-xs text-[#976E44] mt-1">💬 Comment required</p>
                      )}
                  </button>
                ))}
              </div>
            </div>
            {capturedLocation && (
              <div className="bg-[#A2B9AF]/10 border border-[#A2B9AF] rounded-lg p-3">
                <div className="flex items-center space-x-2 mb-2">
                  <CheckCircle className="h-4 w-4 text-[#4F6A64]" />
                  <span className="text-sm font-medium text-[#4F6A64]">Location Captured</span>
                </div>
                <p className="text-xs text-[#4F6A64] truncate">{capturedLocation.address}</p>
                <p className="text-xs text-[#4F6A64]">
                  Accuracy: ±{Math.round(capturedLocation.accuracy || 0)}m
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCapturedLocation(null);
                    setShowLocationCapture(true);
                  }}
                  className="mt-2 text-xs h-7"
                >
                  <Navigation className="h-3 w-3 mr-1" />
                  Change Location
                </Button>
              </div>
            )}

            {/* Photo Capture Section */}
            {selectedOption && selectedOption.requiresPhoto && (
              <div>
                <label className="block text-sm font-medium text-[#546A7A] mb-2">
                  Verification Photos <span className="text-[#E17F70]">*</span>
                </label>
                <PhotoCapture
                  onPhotoCapture={handlePhotoCapture}
                  maxPhotos={1}
                  required={true}
                  label="Onsite Verification Photos"
                  description="Take photos to verify your presence at the customer location"
                  className=""
                />
              </div>
            )}

            {/* Comment Section */}
            {selectedOption && (
              <div>
                <label className="block text-sm font-medium text-[#546A7A] mb-2">
                  Comment {selectedOption.requiresComment && <span className="text-[#E17F70]">*</span>}
                </label>
                <Textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={`Add a comment about ${selectedOption.label.toLowerCase()}...`}
                  rows={3}
                  className="w-full"
                />
              </div>
            )}

            {/* Inline Expense Fields on Onsite Start (or completing a saved Draft) */}
            {selectedOption && hasCompletedResolution && (
              <LinkedExpenseSummaryBadge
                submittedClaims={submittedClaims}
                expenseResolutionStatus={ticket?.expenseResolutionStatus}
              />
            )}

            {shouldRenderInlineExpenseForm && (
              <InlineStatusExpenseFields
                value={expenseDraft}
                onChange={setExpenseDraft}
                context={expenseContext}
                allowSkip={!isOnsiteStart && !draftClaim}
                allowDraftAtStart={isOnsiteStart}
                isCompletingDraft={Boolean(draftClaim)}
                capturedLocation={capturedLocation}
                linkedCount={submittedClaims.length || ticket._count?.expenseClaims || 0}
                disabled={isUpdating}
              />
            )}

            {/* Action Buttons */}
            <div className="flex justify-end space-x-3 pt-4 border-t">
              <Button variant="outline" onClick={handleClose} disabled={isUpdating}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={!selectedStatus || isUpdating}
                className="bg-[#6F8A9D] hover:bg-[#546A7A]"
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
        </DialogContent>
      </Dialog>
    </>
  );
}

export default TicketStatusDialogWithLocation;
