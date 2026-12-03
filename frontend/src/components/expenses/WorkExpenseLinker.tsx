'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  Car,
  Bike,
  Receipt,
  MapPin,
  ArrowRight,
  Sparkles,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Camera,
  Upload,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { expenseService } from '@/services/expense.service';
import { getDrivingRoute } from '@/lib/mapbox';
import { resolveProofUrl, isPdfUrl } from '@/lib/proofUtils';

export const STANDARD_BIKE_RATE = 5.0;

export const ACTIVITY_TYPE_TO_PURPOSE_MAP: Record<string, string> = {
  TICKET_WORK: 'Breakdown Maintenance',
  BD_VISIT: 'Site Survey & Inspection',
  PO_DISCUSSION: 'Other',
  SPARE_REPLACEMENT: 'Spare Parts Replacement',
  TRAVEL: 'Other',
  TRAINING: 'Customer Training',
  MEETING: 'Other',
  MAINTENANCE: 'Preventive Maintenance (AMC)',
  MAINTENANCE_PLANNED: 'Preventive Maintenance (AMC)',
  DOCUMENTATION: 'Other',
  INSTALLATION: 'Installation & Commissioning',
  REVIEW_MEETING: 'Other',
  RELOCATION: 'Relocation / Re-installation',
  OTHER: 'Other',
  WORK_FROM_HOME: 'Other',
};

const CATEGORIES = [
  { id: 'TRAVELLING', label: 'Travelling / Mileage' },
  { id: 'DA', label: 'Daily Allowance / Food' },
  { id: 'ROOMS', label: 'Rooms / Hotel Stay' },
  { id: 'OTHERS', label: 'Tolls / Parking / Misc' },
] as const;

const TRAVEL_MODES = [
  { id: 'BIKE', label: 'Bike (₹5/km)' },
  { id: 'CAR', label: 'Car / Cab' },
  { id: 'AUTO', label: 'Auto' },
  { id: 'RAPIDO', label: 'Rapido' },
  { id: 'METRO', label: 'Metro' },
  { id: 'BUS', label: 'Bus' },
  { id: 'TRAIN', label: 'Train' },
  { id: 'FLIGHT', label: 'Flight' },
] as const;

export interface WorkExpenseContext {
  activityId?: number;
  activityLogId?: number;
  activityScheduleId?: number;
  activityType?: string;
  activityTitle?: string;
  ticketId?: number | string;
  ticketNo?: string;
  customerId?: number;
  customerName?: string;
  assetId?: number;
  machineNo?: string;
  location?: string;
  poSoNo?: string;
  zone?: string;
  purpose?: string;
  fromLocation?: string;
  toLocation?: string;
  fromCoords?: [number, number] | null; // [lng, lat]
  toCoords?: [number, number] | null;   // [lng, lat]
  distanceKm?: number | string;
  date?: string;
}

interface ExpenseRowDraft {
  id: number;
  category: 'TRAVELLING' | 'DA' | 'ROOMS' | 'OTHERS';
  travelMode: string;
  fromLocation: string;
  toLocation: string;
  distanceKm: string;
  isRoundTrip: boolean;
  amount: string;
  merchant: string;
  description: string;
}

interface WorkExpenseLinkerProps {
  isOpen: boolean;
  onClose: () => void;
  context: WorkExpenseContext;
  onSuccess?: (claim?: any) => void;
}

async function compressReceiptIfNeeded(file: File): Promise<File> {
  if (!file || !file.type || !file.type.startsWith('image/') || file.size < 1.2 * 1024 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxDim = 1600;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              if (blob && blob.size < file.size) {
                const base = (file.name || 'receipt').replace(/\.[^/.]+$/, '');
                resolve(new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }));
              } else {
                resolve(file);
              }
            },
            'image/jpeg',
            0.85
          );
        } catch {
          resolve(file);
        }
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
}

export default function WorkExpenseLinker({
  isOpen,
  onClose,
  context,
  onSuccess,
}: WorkExpenseLinkerProps) {
  const effectiveActivityLogId = context.activityLogId ?? context.activityId;
  const effectiveDate = context.date || new Date().toISOString().split('T')[0];
  const defaultPurpose =
    context.purpose ||
    (context.activityType ? ACTIVITY_TYPE_TO_PURPOSE_MAP[context.activityType] : '') ||
    'Breakdown Maintenance';

  const [place, setPlace] = useState(context.location || context.toLocation || '');
  const [poSoNo, setPoSoNo] = useState(context.poSoNo || '');
  const [purpose, setPurpose] = useState(defaultPurpose);
  const [rows, setRows] = useState<ExpenseRowDraft[]>([]);
  const [receipts, setReceipts] = useState<Array<{ url: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [calculatingRoute, setCalculatingRoute] = useState(false);

  // Already-linked & unlinked existing claims (Anti-duplicate + Link Existing!)
  const [linkedClaims, setLinkedClaims] = useState<any[]>([]);
  const [unlinkedClaims, setUnlinkedClaims] = useState<any[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [linkingId, setLinkingId] = useState<number | null>(null);
  const [showUnlinkedList, setShowUnlinkedList] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Initialize form from context whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setPlace(context.location || context.toLocation || '');
    setPoSoNo(context.poSoNo || '');
    setPurpose(
      context.purpose ||
        (context.activityType ? ACTIVITY_TYPE_TO_PURPOSE_MAP[context.activityType] : '') ||
        'Breakdown Maintenance'
    );
    setReceipts([]);

    const initialKm = context.distanceKm ? String(context.distanceKm) : '';
    const kmNum = parseFloat(initialKm) || 0;
    const initialAmt = kmNum > 0 ? String(Math.round(kmNum * STANDARD_BIKE_RATE)) : '';

    setRows([
      {
        id: 1,
        category: 'TRAVELLING',
        travelMode: 'BIKE',
        fromLocation: context.fromLocation || '',
        toLocation: context.toLocation || context.location || '',
        distanceKm: initialKm,
        isRoundTrip: false,
        amount: initialAmt,
        merchant: '',
        description: '',
      },
    ]);

    // Fetch already linked claims and unlinked personal claims
    const loadExistingLinks = async () => {
      setLoadingClaims(true);
      try {
        const requests: Promise<any>[] = [
          expenseService.getExpenses({ unlinked: 'true', limit: 10 }).catch(() => ({ expenses: [] })),
        ];
        if (context.ticketId) {
          requests.unshift(
            expenseService.getExpenses({ ticketId: context.ticketId, limit: 20 }).catch(() => ({ expenses: [] }))
          );
        } else if (effectiveActivityLogId) {
          requests.unshift(
            expenseService.getExpenses({ activityLogId: effectiveActivityLogId, limit: 20 }).catch(() => ({ expenses: [] }))
          );
        } else if (context.activityScheduleId) {
          requests.unshift(
            expenseService.getExpenses({ activityScheduleId: context.activityScheduleId, limit: 20 }).catch(() => ({ expenses: [] }))
          );
        } else {
          requests.unshift(Promise.resolve({ expenses: [] }));
        }

        const [linkedRes, unlinkedRes] = await Promise.all(requests);
        setLinkedClaims(linkedRes?.expenses || []);
        setUnlinkedClaims(unlinkedRes?.expenses || []);
      } finally {
        setLoadingClaims(false);
      }
    };
    loadExistingLinks();

    // Auto-calculate Mapbox driving route distance if GPS coordinates exist and no KM was precomputed
    if (!context.distanceKm && context.fromCoords && context.toCoords) {
      setCalculatingRoute(true);
      getDrivingRoute(context.fromCoords, context.toCoords)
        .then((routeData: any) => {
          const singleKm = parseFloat(routeData?.routes?.[0]?.distanceKm || '0');
          if (singleKm > 0) {
            const roundedKm = singleKm.toFixed(1);
            const amt = Math.round(singleKm * STANDARD_BIKE_RATE);
            setRows((prev) =>
              prev.map((r, i) =>
                i === 0 && r.category === 'TRAVELLING' && r.travelMode === 'BIKE'
                  ? { ...r, distanceKm: roundedKm, amount: String(amt) }
                  : r
              )
            );
          }
        })
        .catch(() => null)
        .finally(() => setCalculatingRoute(false));
    }
  }, [isOpen, context.ticketId, effectiveActivityLogId, context.activityScheduleId]);

  const updateRow = (index: number, patch: Partial<ExpenseRowDraft>) => {
    setRows((prev) => {
      const next = [...prev];
      const current = { ...next[index], ...patch };

      // Auto-recompute Bike mileage amount when distance/mode/roundTrip changes
      if (
        current.category === 'TRAVELLING' &&
        current.travelMode === 'BIKE' &&
        ('distanceKm' in patch || 'isRoundTrip' in patch || 'travelMode' in patch)
      ) {
        const baseKm = parseFloat(current.distanceKm) || 0;
        const effectiveKm = current.isRoundTrip ? baseKm * 2 : baseKm;
        if (baseKm > 0) {
          current.amount = String(Math.round(effectiveKm * STANDARD_BIKE_RATE));
        }
      }

      next[index] = current;
      return next;
    });
  };

  const addRow = (category: ExpenseRowDraft['category'] = 'DA') => {
    setRows((prev) => [
      ...prev,
      {
        id: Date.now(),
        category,
        travelMode: category === 'TRAVELLING' ? 'CAR' : '',
        fromLocation: '',
        toLocation: '',
        distanceKm: '',
        isRoundTrip: false,
        amount: category === 'DA' ? '150' : '',
        merchant: '',
        description: '',
      },
    ]);
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleFilesSelected = async (fileListInput: FileList | null) => {
    if (!fileListInput || fileListInput.length === 0) return;
    setUploading(true);
    try {
      const rawFiles = Array.from(fileListInput);
      const compressed = await Promise.all(rawFiles.map(compressReceiptIfNeeded));
      try {
        const res = await expenseService.uploadReceipts(compressed);
        if (res?.files?.length) {
          setReceipts((prev) => [
            ...prev,
            ...res.files.map((f: any) => ({ url: f.url, name: f.originalName || f.filename })),
          ]);
        }
      } catch {
        for (const f of compressed) {
          const single = await expenseService.uploadReceipt(f);
          if (single?.url) {
            setReceipts((prev) => [...prev, { url: single.url, name: single.originalName || f.name }]);
          }
        }
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to upload receipt file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleLinkExisting = async (claim: any) => {
    setLinkingId(claim.id);
    try {
      const res = await expenseService.linkExpense(claim.id, {
        ticketId: context.ticketId ? Number(context.ticketId) : null,
        ticketNo: context.ticketNo || null,
        activityLogId: effectiveActivityLogId || null,
        activityScheduleId: context.activityScheduleId || null,
        submitNow: claim.status === 'DRAFT',
      });
      toast.success(`Linked claim ${claim.claimNumber} to this work!`);
      if (onSuccess) onSuccess(res.claim || claim);
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to link existing expense');
    } finally {
      setLinkingId(null);
    }
  };

  const buildRowDescription = (r: ExpenseRowDraft) => {
    const parts: string[] = [];
    if (r.merchant.trim()) parts.push(`Merchant: ${r.merchant.trim()}`);
    if (r.category === 'TRAVELLING') {
      if (r.travelMode === 'BIKE') {
        const baseKm = parseFloat(r.distanceKm) || 0;
        const effectiveKm = r.isRoundTrip ? baseKm * 2 : baseKm;
        parts.push('[Travel: Bike (Mileage)]');
        if (r.fromLocation || r.toLocation) {
          parts.push(
            `Route: ${r.fromLocation || 'Origin'} → ${r.toLocation || 'Site'}${
              r.isRoundTrip ? ' (Round Trip)' : ''
            } (${effectiveKm} km @ ₹${STANDARD_BIKE_RATE}/km)`
          );
        }
      } else {
        const modeObj = TRAVEL_MODES.find((m) => m.id === r.travelMode);
        parts.push(`[Travel: ${modeObj?.label || r.travelMode || 'Cab'}]`);
        if (r.fromLocation || r.toLocation) {
          parts.push(`Route: ${r.fromLocation || 'Origin'} → ${r.toLocation || 'Site'}`);
        }
      }
    }
    if (r.description.trim()) parts.push(r.description.trim());
    return parts.join(' | ') || `${r.category} for ${context.activityTitle || context.ticketNo || 'Field Visit'}`;
  };

  const totalAmount = useMemo(
    () => rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0),
    [rows]
  );

  const handleSubmitClaim = async (saveAsDraft = false) => {
    const validRows = rows.filter((r) => (parseFloat(r.amount) || 0) > 0);
    if (validRows.length === 0) {
      toast.error('Enter at least one expense amount greater than ₹0.');
      return;
    }

    setSubmitting(true);
    try {
      const combinedReceipts = receipts.map((r) => r.url).join(',') || null;
      const items = validRows.map((r) => {
        const baseKm = parseFloat(r.distanceKm) || 0;
        const effectiveKm = r.isRoundTrip ? baseKm * 2 : baseKm;
        return {
          category: r.category,
          amount: parseFloat(r.amount),
          expenseDate: effectiveDate,
          description: buildRowDescription(r),
          travelMode: r.category === 'TRAVELLING' ? r.travelMode || null : null,
          fromLocation: r.category === 'TRAVELLING' ? r.fromLocation || null : null,
          toLocation: r.category === 'TRAVELLING' ? r.toLocation || null : null,
          distanceKm: r.category === 'TRAVELLING' && effectiveKm > 0 ? effectiveKm : null,
          isRoundTrip: r.category === 'TRAVELLING' ? r.isRoundTrip : false,
          merchant: r.merchant.trim() || null,
          receiptUrl: combinedReceipts,
        };
      });

      const payload = {
        claimDate: effectiveDate,
        customer: context.customerName || '',
        customerId: context.customerId || undefined,
        assetId: context.assetId || undefined,
        machineNo: context.machineNo || undefined,
        location: place.trim() || context.location || '',
        place: place.trim() || context.location || '',
        ticketId: context.ticketId ? Number(context.ticketId) : undefined,
        ticketNo: context.ticketNo ? String(context.ticketNo) : undefined,
        activityLogId: effectiveActivityLogId || undefined,
        activityScheduleId: context.activityScheduleId || undefined,
        poSoNo: poSoNo.trim() || undefined,
        zone: context.zone || undefined,
        purpose,
        receipts: combinedReceipts,
        submitImmediately: !saveAsDraft,
        items,
      };

      const created = await expenseService.createExpense(payload);
      toast.success(
        saveAsDraft
          ? `Draft ${created.claimNumber} saved & linked.`
          : `Expense ${created.claimNumber} submitted for Team Lead approval!`
      );
      if (onSuccess) onSuccess(created);
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save linked expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-0 mx-2 sm:mx-auto rounded-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#546A7A] via-[#6F8A9D] to-[#4F6A64] p-5 text-white">
          <DialogHeader className="p-0">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                <Receipt className="h-5 w-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-lg font-bold text-white flex items-center gap-2">
                  Add & Link Work Expense
                  <Badge className="bg-white/20 text-white border-0 text-[10px]">Zero 2× Entry</Badge>
                </DialogTitle>
                <DialogDescription className="text-white/80 text-xs mt-0.5">
                  Auto-filled from this {context.ticketId ? 'Ticket' : 'Activity'}. Submits straight to approval & links here.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Auto-Filled Context Summary (Zero Re-Entry) */}
          <div className="p-3.5 rounded-xl bg-[#96AEC2]/10 border border-[#96AEC2]/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm text-[#546A7A]">
                <Sparkles className="h-4 w-4 text-[#6F8A9D]" />
                <span>{context.activityTitle || (context.ticketNo ? `Ticket #${context.ticketNo}` : 'Field Work')}</span>
              </div>
              <Badge variant="outline" className="bg-white text-[#546A7A] border-[#96AEC2]/50 text-xs">
                {purpose}
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#5D6E73]">
              {context.customerName && (
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[#6F8A9D] shrink-0" />
                  <span className="truncate font-medium">{context.customerName}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[#6F8A9D] shrink-0" />
                <span>{effectiveDate}</span>
                {context.machineNo && (
                  <span className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-[#AEBFC3]/40">
                    S/N: {context.machineNo}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <Label className="text-[11px] text-[#5D6E73]">Site / Place</Label>
                <Input
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Site location"
                  className="h-8 text-xs bg-white mt-0.5"
                />
              </div>
              <div>
                <Label className="text-[11px] text-[#5D6E73]">PO / SO No (Optional)</Label>
                <Input
                  value={poSoNo}
                  onChange={(e) => setPoSoNo(e.target.value)}
                  placeholder="Auto-filled from Ticket if any"
                  className="h-8 text-xs bg-white mt-0.5"
                />
              </div>
            </div>
          </div>

          {/* Anti-Duplicate Alert: Already Linked Claims */}
          {!loadingClaims && linkedClaims.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {linkedClaims.length} Expense Claim{linkedClaims.length > 1 ? 's' : ''} Already Linked to This Work
                </span>
              </div>
              <div className="space-y-1">
                {linkedClaims.map((lc) => (
                  <div
                    key={lc.id}
                    className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200/70"
                  >
                    <span className="font-mono font-semibold text-[#546A7A]">{lc.claimNumber}</span>
                    <span className="text-[#5D6E73] truncate max-w-[160px]">{lc.purpose || 'Claim'}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-emerald-700">₹{Number(lc.totalAmount || 0).toFixed(0)}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {lc.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Link Existing Unlinked Claim Option */}
          {!loadingClaims && unlinkedClaims.length > 0 && (
            <div className="rounded-xl border border-[#CE9F6B]/50 bg-[#CE9F6B]/10 p-3">
              <button
                type="button"
                onClick={() => setShowUnlinkedList((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[#976E44]"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="h-4 w-4" />
                  Already added a claim in Expenses portal? Link an unlinked claim ({unlinkedClaims.length})
                </span>
                <span>{showUnlinkedList ? 'Hide' : 'Select'}</span>
              </button>
              {showUnlinkedList && (
                <div className="mt-2.5 space-y-1.5 max-h-40 overflow-y-auto">
                  {unlinkedClaims.map((uc) => (
                    <div
                      key={uc.id}
                      className="flex items-center justify-between bg-white p-2 rounded-lg border border-[#CE9F6B]/30 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-[#546A7A]">
                          {uc.claimNumber} • ₹{Number(uc.totalAmount || 0).toFixed(0)} ({uc.status})
                        </div>
                        <div className="text-[11px] text-[#757777] truncate">
                          {uc.customer || uc.location || uc.purpose || 'Unlinked claim'}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={linkingId === uc.id}
                        onClick={() => handleLinkExisting(uc)}
                        className="h-7 px-2.5 text-xs bg-[#6F8A9D] hover:bg-[#546A7A] text-white"
                      >
                        {linkingId === uc.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Link Here'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Expense Items Stack */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#546A7A]">
                Expense Items
              </Label>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={() => addRow('DA')} className="h-7 text-xs">
                  + DA
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => addRow('ROOMS')} className="h-7 text-xs">
                  + Room
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => addRow('OTHERS')} className="h-7 text-xs">
                  + Toll/Misc
                </Button>
              </div>
            </div>

            {rows.map((row, idx) => (
              <div key={row.id} className="p-3.5 rounded-xl border border-[#92A2A5]/60 bg-white space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => updateRow(idx, { category: cat.id })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                          row.category === cat.id
                            ? 'bg-[#546A7A] text-white border-[#546A7A]'
                            : 'bg-gray-50 text-[#5D6E73] border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="text-[#E17F70] hover:text-[#9E3B47] p-1"
                      title="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Travel Mode & Route Details */}
                {row.category === 'TRAVELLING' && (
                  <div className="space-y-2.5 p-2.5 rounded-lg bg-[#AEBFC3]/10 border border-[#AEBFC3]/30">
                    <div className="flex flex-wrap gap-1.5">
                      {TRAVEL_MODES.map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => updateRow(idx, { travelMode: mode.id })}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium border ${
                            row.travelMode === mode.id
                              ? 'bg-[#CE9F6B] text-white border-[#CE9F6B]'
                              : 'bg-white text-[#5D6E73] border-gray-200'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <Label className="text-[11px] text-[#5D6E73]">From</Label>
                        <Input
                          value={row.fromLocation}
                          onChange={(e) => updateRow(idx, { fromLocation: e.target.value })}
                          placeholder="Start location / Home"
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-[#5D6E73]">To</Label>
                        <Input
                          value={row.toLocation}
                          onChange={(e) => updateRow(idx, { toLocation: e.target.value })}
                          placeholder="Customer site"
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    </div>

                    {row.travelMode === 'BIKE' && (
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex-1 min-w-[120px]">
                          <Label className="text-[11px] text-[#5D6E73] flex items-center gap-1">
                            Distance (KM)
                            {calculatingRoute && <Loader2 className="h-3 w-3 animate-spin text-[#6F8A9D]" />}
                          </Label>
                          <Input
                            type="number"
                            value={row.distanceKm}
                            onChange={(e) => updateRow(idx, { distanceKm: e.target.value })}
                            placeholder="e.g. 24"
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => updateRow(idx, { isRoundTrip: !row.isRoundTrip })}
                          className={`mt-4 px-3 h-8 rounded-lg text-xs font-semibold border transition-all ${
                            row.isRoundTrip
                              ? 'bg-[#82A094] text-white border-[#82A094]'
                              : 'bg-white text-[#546A7A] border-[#92A2A5]'
                          }`}
                        >
                          {row.isRoundTrip ? '✓ Round Trip (×2)' : 'One-Way (Tap for ×2)'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-[11px] text-[#5D6E73]">
                      Amount (₹) <span className="text-[#E17F70]">*</span>
                    </Label>
                    <Input
                      type="number"
                      value={row.amount}
                      onChange={(e) => updateRow(idx, { amount: e.target.value })}
                      placeholder="0"
                      className="h-9 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-[#5D6E73]">
                      Merchant {row.category === 'TRAVELLING' && row.travelMode === 'BIKE' ? '(Optional)' : '(If any)'}
                    </Label>
                    <Input
                      value={row.merchant}
                      onChange={(e) => updateRow(idx, { merchant: e.target.value })}
                      placeholder="e.g. Uber, Hotel, Toll"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-[#5D6E73]">Notes (Optional)</Label>
                    <Input
                      value={row.description}
                      onChange={(e) => updateRow(idx, { description: e.target.value })}
                      placeholder="Short note"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Receipt Camera / Gallery Upload */}
          <div className="p-3.5 rounded-xl border border-dashed border-[#96AEC2] bg-[#96AEC2]/5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#546A7A]">
                Bills / Receipts (Optional for Bike/DA, recommended for Cab/Hotel/Misc)
              </div>
              <div className="flex gap-2">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploading}
                  onClick={() => cameraInputRef.current?.click()}
                  className="h-8 text-xs"
                >
                  <Camera className="h-3.5 w-3.5 mr-1" />
                  Camera
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 text-xs"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Upload className="h-3.5 w-3.5 mr-1" />}
                  Upload Bill
                </Button>
              </div>
            </div>

            {receipts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {receipts.map((r, i) => (
                  <div
                    key={`${r.url}-${i}`}
                    className="flex items-center gap-1.5 bg-white border border-[#92A2A5]/60 rounded-lg px-2 py-1 text-xs"
                  >
                    {!isPdfUrl(r.url) ? (
                      <img src={resolveProofUrl(r.url)} alt={r.name} className="w-6 h-6 rounded object-cover" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#6F8A9D]" />
                    )}
                    <span className="max-w-[120px] truncate">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => setReceipts((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-[#E17F70] hover:text-[#9E3B47]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Total Bar */}
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-emerald-900">Total Claim Amount</div>
              <div className="text-[11px] text-emerald-700">Linked directly & sent to Lead Approval</div>
            </div>
            <div className="text-2xl font-bold text-emerald-700">
              ₹{totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Button
              type="button"
              onClick={() => handleSubmitClaim(false)}
              disabled={submitting || uploading || totalAmount <= 0}
              className="flex-1 bg-gradient-to-r from-[#4F6A64] to-[#6F8A9D] hover:opacity-95 text-white h-11 font-semibold"
            >
              {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
              Submit & Link Expense
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleSubmitClaim(true)}
              disabled={submitting || uploading || totalAmount <= 0}
              className="h-11 text-xs"
            >
              Save Draft
            </Button>
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting} className="h-11">
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
