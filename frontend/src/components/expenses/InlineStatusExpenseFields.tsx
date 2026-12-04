'use client';

import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Receipt,
  CheckCircle2,
  Plus,
  Trash2,
  Upload,
  Navigation,
  FileText,
  X,
  ArrowLeftRight,
  Bike,
  Car,
  CheckCircle,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { expenseService } from '@/services/expense.service';
import { searchPlaces } from '@/lib/mapbox';
import InlineMileageMap from '@/components/InlineMileageMap';
import {
  STANDARD_BIKE_RATE,
  ACTIVITY_TYPE_TO_PURPOSE_MAP,
  WorkExpenseContext,
} from '@/components/expenses/WorkExpenseLinker';

export type StatusExpenseMode = 'SKIP' | 'ADD_NOW' | 'NO_EXPENSE';

export interface InlineExpenseRowDraft {
  id: number;
  category: 'TRAVELLING' | 'DA' | 'ROOMS' | 'OTHERS';
  travelMode: string;
  fromLocation: string;
  toLocation: string;
  fromCoords: [number, number] | null;
  toCoords: [number, number] | null;
  distanceKm: string;
  isRoundTrip: boolean;
  amount: string;
  merchant: string;
  description: string;
}

export interface InlineExpenseDraftState {
  mode: StatusExpenseMode;
  existingDraftId?: number | null;
  purpose: string;
  poSoNo: string;
  place: string;
  submitImmediately: boolean;
  rows: InlineExpenseRowDraft[];
  receiptFiles: File[];
  existingReceipts: string[];
}

const CATEGORIES = [
  { id: 'TRAVELLING', label: 'Travelling / Mileage' },
  { id: 'DA', label: 'DA / Food' },
  { id: 'ROOMS', label: 'Rooms / Hotel' },
  { id: 'OTHERS', label: 'Toll / Misc' },
] as const;

const TRAVEL_MODES = [
  { id: 'BIKE', label: 'Bike (₹5/km)', requiresMap: true },
  { id: 'CAR', label: 'Car / Cab', requiresMap: false },
  { id: 'AUTO', label: 'Auto', requiresMap: false },
  { id: 'RAPIDO', label: 'Rapido', requiresMap: false },
  { id: 'METRO', label: 'Metro', requiresMap: false },
  { id: 'BUS', label: 'Bus', requiresMap: false },
  { id: 'TRAIN', label: 'Train', requiresMap: false },
  { id: 'FLIGHT', label: 'Flight', requiresMap: false },
] as const;

const SITE_PURPOSES = [
  'Breakdown Maintenance',
  'Preventive Maintenance (AMC)',
  'Installation & Commissioning',
  'Site Survey & Inspection',
  'Spare Parts Replacement',
  'Customer Training',
  'Relocation / Re-installation',
  'Other',
];

async function compressReceiptFile(file: File): Promise<File> {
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

function createDefaultRow(
  context: WorkExpenseContext = {},
  capturedLocation?: { latitude: number; longitude: number; address?: string } | null
): InlineExpenseRowDraft {
  const kmStr = context.distanceKm ? String(context.distanceKm) : '';
  const kmNum = parseFloat(kmStr) || 0;
  const initialAmt = kmNum > 0 ? String(Math.round(kmNum * STANDARD_BIKE_RATE)) : '';
  const gpsFromAddr =
    context.fromLocation ||
    capturedLocation?.address ||
    (capturedLocation ? `${capturedLocation.latitude.toFixed(5)}, ${capturedLocation.longitude.toFixed(5)}` : '');
  const gpsFromCoords: [number, number] | null =
    context.fromCoords ||
    (capturedLocation ? [capturedLocation.longitude, capturedLocation.latitude] : null);

  return {
    id: 1,
    category: 'TRAVELLING',
    travelMode: 'BIKE',
    fromLocation: gpsFromAddr,
    toLocation: context.toLocation || context.location || '',
    fromCoords: gpsFromCoords,
    toCoords: context.toCoords || null,
    distanceKm: kmStr,
    isRoundTrip: false,
    amount: initialAmt,
    merchant: '',
    description: '',
  };
}

export function createInitialInlineExpenseDraft(
  context: WorkExpenseContext = {},
  defaultMode: StatusExpenseMode = 'SKIP',
  capturedLocation?: { latitude: number; longitude: number; address?: string } | null
): InlineExpenseDraftState {
  const defaultPurpose =
    context.purpose ||
    (context.activityType ? ACTIVITY_TYPE_TO_PURPOSE_MAP[context.activityType] : '') ||
    'Breakdown Maintenance';

  return {
    mode: defaultMode,
    existingDraftId: null,
    purpose: defaultPurpose,
    poSoNo: context.poSoNo || '',
    place: context.location || context.toLocation || capturedLocation?.address || '',
    submitImmediately: true,
    rows: [createDefaultRow(context, capturedLocation)],
    receiptFiles: [],
    existingReceipts: [],
  };
}

function extractUserNoteFromDescription(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .split(' | ')
    .filter(
      (part) =>
        part &&
        !part.startsWith('Merchant:') &&
        !part.startsWith('[Travel:') &&
        !part.startsWith('Route:')
    )
    .join(' | ')
    .trim();
}

export function draftStateFromExistingClaim(
  claim: any,
  context: WorkExpenseContext = {},
  capturedLocation?: { latitude: number; longitude: number; address?: string } | null
): InlineExpenseDraftState {
  const base = createInitialInlineExpenseDraft(context, 'ADD_NOW', capturedLocation);
  const items: any[] = Array.isArray(claim?.items) ? claim.items : [];
  const rows: InlineExpenseRowDraft[] =
    items.length > 0
      ? items.map((it, idx) => ({
          id: it.id || idx + 1,
          category: (['TRAVELLING', 'DA', 'ROOMS', 'OTHERS'].includes(it.category)
            ? it.category
            : 'TRAVELLING') as InlineExpenseRowDraft['category'],
          travelMode: it.travelMode || (it.category === 'TRAVELLING' ? 'BIKE' : ''),
          fromLocation: it.fromLocation || context.fromLocation || capturedLocation?.address || '',
          toLocation: it.toLocation || context.toLocation || context.location || '',
          fromCoords: context.fromCoords || (capturedLocation ? [capturedLocation.longitude, capturedLocation.latitude] : null),
          toCoords: context.toCoords || null,
          distanceKm: it.distanceKm != null && Number(it.distanceKm) > 0 ? String(it.distanceKm) : '',
          isRoundTrip: Boolean(it.isRoundTrip),
          amount: it.amount != null && Number(it.amount) > 0 ? String(it.amount) : '',
          merchant: it.merchant || '',
          description: extractUserNoteFromDescription(it.description),
        }))
      : base.rows;

  const existingReceipts = claim?.receipts
    ? String(claim.receipts)
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];

  return {
    ...base,
    mode: 'ADD_NOW',
    existingDraftId: claim?.id ?? null,
    purpose: claim?.purpose || base.purpose,
    poSoNo: claim?.poSoNo ?? base.poSoNo,
    place: claim?.location || base.place,
    submitImmediately: true,
    rows,
    receiptFiles: [],
    existingReceipts,
  };
}

export function validateInlineExpenseDraft(
  draft: InlineExpenseDraftState,
  options: { allowDraftAtStart?: boolean } = {}
): string | null {
  if (draft.mode !== 'ADD_NOW') return null;

  for (const r of draft.rows) {
    if (r.category === 'TRAVELLING' && !r.travelMode) {
      return 'Please select a travel mode (e.g. Bike, Car, Auto) or choose No Expense.';
    }
  }

  const total = draft.rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  if (draft.submitImmediately && total <= 0) {
    return options.allowDraftAtStart
      ? 'Enter an amount greater than ₹0 to submit now, or uncheck "Submit directly" to save Category & Travel Mode as a Draft for completion.'
      : 'Please enter an expense amount greater than ₹0 (or choose No Expense).';
  }

  return null;
}

function buildRowDescription(r: InlineExpenseRowDraft, context: WorkExpenseContext): string {
  const parts: string[] = [];
  if (r.merchant.trim()) parts.push(`Merchant: ${r.merchant.trim()}`);
  if (r.category === 'TRAVELLING') {
    if (r.travelMode === 'BIKE') {
      const effectiveKm = parseFloat(r.distanceKm) || 0;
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
      parts.push(`[Travel: ${modeObj?.label || r.travelMode || 'Travel'}]`);
      if (r.fromLocation || r.toLocation) {
        parts.push(`Route: ${r.fromLocation || 'Origin'} → ${r.toLocation || 'Site'}`);
      }
    }
  }
  if (r.description.trim()) parts.push(r.description.trim());
  return (
    parts.join(' | ') ||
    `${r.category} for ${context.ticketNo ? `Ticket #${context.ticketNo}` : context.activityTitle || 'Field Visit'}`
  );
}

export async function submitInlineExpenseDraft({
  draft,
  context,
  fallbackLocation,
}: {
  draft: InlineExpenseDraftState;
  context: WorkExpenseContext;
  fallbackLocation?: string;
}): Promise<{ createdClaim?: any }> {
  const effectiveActivityLogId = context.activityLogId ?? context.activityId;

  if (draft.mode === 'NO_EXPENSE') {
    if (context.ticketId) {
      await expenseService.setTicketExpenseResolution(context.ticketId, 'NO_EXPENSE').catch(() => null);
    } else if (effectiveActivityLogId) {
      await expenseService.setActivityExpenseResolution(effectiveActivityLogId, 'NO_EXPENSE').catch(() => null);
    }
    return {};
  }

  if (draft.mode !== 'ADD_NOW') {
    return {};
  }

  const total = draft.rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  const itemsToSave = draft.submitImmediately
    ? draft.rows.filter((r) => (parseFloat(r.amount) || 0) > 0)
    : draft.rows;

  if (itemsToSave.length === 0) {
    return {};
  }

  let uploadedUrls: string[] = [...(draft.existingReceipts || [])];
  if (draft.receiptFiles.length > 0) {
    const compressed = await Promise.all(draft.receiptFiles.map(compressReceiptFile));
    try {
      const uploadRes = await expenseService.uploadReceipts(compressed);
      if (Array.isArray(uploadRes?.files) && uploadRes.files.length > 0) {
        uploadedUrls.push(...uploadRes.files.map((f: any) => f.url).filter(Boolean));
      }
    } catch {
      for (const file of compressed) {
        const single = await expenseService.uploadReceipt(file).catch(() => null);
        if (single?.url) uploadedUrls.push(single.url);
      }
    }
  }
  const combinedReceipts = uploadedUrls.length > 0 ? uploadedUrls.join(',') : null;

  const effectiveDate = context.date || new Date().toISOString().split('T')[0];
  const resolvedPlace = draft.place.trim() || fallbackLocation || context.location || context.toLocation || '';

  const mappedItems = itemsToSave.map((r) => {
    const effectiveKm = parseFloat(r.distanceKm) || 0;
    const amt = parseFloat(r.amount) || 0;
    return {
      category: r.category,
      amount: amt,
      expenseDate: effectiveDate,
      description: buildRowDescription(r, context),
      travelMode: r.category === 'TRAVELLING' ? r.travelMode || null : null,
      fromLocation: r.category === 'TRAVELLING' ? r.fromLocation.trim() || null : null,
      toLocation: r.category === 'TRAVELLING' ? r.toLocation.trim() || null : null,
      distanceKm: r.category === 'TRAVELLING' && r.travelMode === 'BIKE' && effectiveKm > 0 ? effectiveKm : null,
      isRoundTrip: r.category === 'TRAVELLING' && r.travelMode === 'BIKE' ? r.isRoundTrip : false,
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
    location: resolvedPlace,
    place: resolvedPlace,
    ticketId: context.ticketId ? Number(context.ticketId) : undefined,
    ticketNo: context.ticketNo ? String(context.ticketNo) : undefined,
    activityLogId: effectiveActivityLogId || undefined,
    activityScheduleId: context.activityScheduleId || undefined,
    poSoNo: draft.poSoNo.trim() || undefined,
    zone: context.zone || undefined,
    purpose: draft.purpose || 'Breakdown Maintenance',
    receipts: combinedReceipts,
    submitImmediately: draft.submitImmediately && total > 0,
    items: mappedItems,
  };

  if (draft.existingDraftId) {
    const updated = await expenseService.updateExpense(draft.existingDraftId, payload);
    if (draft.submitImmediately && total > 0) {
      const submitted = await expenseService.submitExpense(draft.existingDraftId);
      return { createdClaim: submitted?.claim || updated };
    }
    return { createdClaim: updated };
  }

  const createdClaim = await expenseService.createExpense(payload);
  return { createdClaim };
}

export function useLinkedWorkExpenseState({
  isOpen,
  ticketId,
  activityLogId,
}: {
  isOpen: boolean;
  ticketId?: number | string | null;
  activityLogId?: number | string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [claims, setClaims] = useState<any[]>([]);

  useEffect(() => {
    if (!isOpen || (!ticketId && !activityLogId)) {
      setClaims([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const params = ticketId ? { ticketId, limit: 20 } : { activityLogId, limit: 20 };
    expenseService
      .getExpenses(params)
      .then((res) => {
        if (!cancelled) {
          setClaims(Array.isArray(res?.expenses) ? res.expenses : []);
        }
      })
      .catch(() => {
        if (!cancelled) setClaims([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, ticketId, activityLogId]);

  const draftClaim = useMemo(() => claims.find((c) => c.status === 'DRAFT') || null, [claims]);
  const submittedClaims = useMemo(() => claims.filter((c) => c.status !== 'DRAFT'), [claims]);

  return { loading, claims, draftClaim, submittedClaims };
}

export function LinkedExpenseSummaryBadge({
  submittedClaims,
  expenseResolutionStatus,
}: {
  submittedClaims: any[];
  expenseResolutionStatus?: string;
}) {
  if (submittedClaims.length > 0) {
    const total = submittedClaims.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
        <span className="font-semibold flex items-center gap-1.5">
          <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
          Expense Linked: {submittedClaims.map((c) => c.claimNumber).join(', ')}
        </span>
        <span className="font-bold text-emerald-700">
          ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </span>
      </div>
    );
  }

  if (expenseResolutionStatus === 'NO_EXPENSE') {
    return (
      <div className="rounded-xl border border-[#AEBFC3]/50 bg-[#AEBFC3]/10 px-3.5 py-2 flex items-center gap-2 text-xs text-[#4F6A64] font-medium">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Marked as No Expense for this work item.
      </div>
    );
  }

  return null;
}

interface InlineStatusExpenseFieldsProps {
  value: InlineExpenseDraftState;
  onChange: (next: InlineExpenseDraftState) => void;
  context: WorkExpenseContext;
  allowSkip?: boolean;
  allowDraftAtStart?: boolean;
  isCompletingDraft?: boolean;
  capturedLocation?: { latitude: number; longitude: number; address?: string } | null;
  linkedCount?: number;
  compactMap?: boolean;
  disabled?: boolean;
}

export function InlineStatusExpenseFields({
  value,
  onChange,
  context,
  allowSkip = false,
  allowDraftAtStart = false,
  isCompletingDraft = false,
  capturedLocation,
  linkedCount = 0,
  compactMap = true,
  disabled = false,
}: InlineStatusExpenseFieldsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const geocodedTargetsRef = useRef<Set<string>>(new Set());
  const valueRef = useRef(value);
  valueRef.current = value;

  const totalAmount = useMemo(
    () => value.rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0),
    [value.rows]
  );

  // Auto-geocode destination address once for Bike ₹5/km map rows when toCoords is missing
  useEffect(() => {
    if (value.mode !== 'ADD_NOW') return;
    value.rows.forEach((row, idx) => {
      if (row.category !== 'TRAVELLING' || row.travelMode !== 'BIKE') return;
      const toQuery = (row.toLocation || context.toLocation || context.location || '').trim();
      if (!toQuery || row.toCoords || geocodedTargetsRef.current.has(`${idx}:${toQuery}`)) return;
      geocodedTargetsRef.current.add(`${idx}:${toQuery}`);
      searchPlaces(toQuery)
        .then((hits) => {
          const coords = hits?.[0]?.coords;
          if (!coords) return;
          const latest = valueRef.current;
          const nextRows = latest.rows.map((r, i) =>
            i === idx && !r.toCoords ? { ...r, toCoords: coords as [number, number] } : r
          );
          onChange({ ...latest, rows: nextRows });
        })
        .catch(() => null);
    });
  }, [value.mode, value.rows, context.toLocation, context.location, onChange]);

  const setMode = (mode: StatusExpenseMode) => {
    onChange({ ...value, mode });
  };

  const updateRow = (index: number, patch: Partial<InlineExpenseRowDraft>) => {
    const nextRows = [...value.rows];
    const current = { ...nextRows[index], ...patch };

    if ('category' in patch && patch.category === 'TRAVELLING' && !current.travelMode) {
      current.travelMode = 'BIKE';
    }
    if ('travelMode' in patch && patch.travelMode !== 'BIKE') {
      current.distanceKm = '';
      current.isRoundTrip = false;
    }

    nextRows[index] = current;
    onChange({ ...value, rows: nextRows });
  };

  const addRow = (category: InlineExpenseRowDraft['category']) => {
    const gpsFromAddr =
      capturedLocation?.address ||
      (capturedLocation ? `${capturedLocation.latitude.toFixed(5)}, ${capturedLocation.longitude.toFixed(5)}` : '');
    const gpsFromCoords: [number, number] | null = capturedLocation
      ? [capturedLocation.longitude, capturedLocation.latitude]
      : null;

    onChange({
      ...value,
      rows: [
        ...value.rows,
        {
          id: Date.now() + Math.floor(Math.random() * 1000),
          category,
          travelMode: category === 'TRAVELLING' ? 'BIKE' : '',
          fromLocation: category === 'TRAVELLING' ? gpsFromAddr : '',
          toLocation: category === 'TRAVELLING' ? context.toLocation || context.location || '' : '',
          fromCoords: category === 'TRAVELLING' ? gpsFromCoords : null,
          toCoords: category === 'TRAVELLING' ? context.toCoords || null : null,
          distanceKm: '',
          isRoundTrip: false,
          amount: category === 'DA' ? '150' : '',
          merchant: '',
          description: '',
        },
      ],
    });
  };

  const removeRow = (index: number) => {
    if (value.rows.length <= 1) return;
    onChange({ ...value, rows: value.rows.filter((_, i) => i !== index) });
  };

  const handleUseGpsOrigin = (index: number) => {
    if (capturedLocation) {
      const gpsLabel =
        capturedLocation.address ||
        `${capturedLocation.latitude.toFixed(5)}, ${capturedLocation.longitude.toFixed(5)}`;
      updateRow(index, {
        fromLocation: gpsLabel,
        fromCoords: [capturedLocation.longitude, capturedLocation.latitude],
      });
      return;
    }
    if (typeof window !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          updateRow(index, {
            fromLocation: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
            fromCoords: [pos.coords.longitude, pos.coords.latitude],
          });
        },
        () => toast.error('Unable to read current GPS coordinates')
      );
    }
  };

  return (
    <div className="rounded-xl border border-[#96AEC2]/60 bg-[#96AEC2]/10 p-3.5 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#546A7A]" />
          <span className="text-xs font-bold text-[#546A7A]">
            {isCompletingDraft
              ? 'Complete Linked Draft Expense'
              : allowDraftAtStart
                ? 'Onsite Expense (Bike ₹5/km or Travel / Allowance)'
                : 'Work Expense Details'}
          </span>
          {linkedCount > 0 && !isCompletingDraft && (
            <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px]">
              {linkedCount} linked
            </Badge>
          )}
        </div>
        {value.mode === 'ADD_NOW' && totalAmount > 0 && (
          <span className="text-xs font-extrabold text-[#4F6A64] bg-white px-2.5 py-0.5 rounded-full border border-[#82A094]/40">
            Total: ₹{totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </span>
        )}
      </div>

      {/* Mode Selector: Add Expense vs No Expense (and Skip if optional fallback) */}
      <div className={`grid gap-2 ${allowSkip ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setMode('ADD_NOW')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
            value.mode === 'ADD_NOW'
              ? 'bg-[#546A7A] text-white border-[#546A7A] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <Receipt className="h-3.5 w-3.5 shrink-0" />
          <span>{isCompletingDraft ? 'Complete Expense' : 'Add Expense'}</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setMode('NO_EXPENSE')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
            value.mode === 'NO_EXPENSE'
              ? 'bg-[#4F6A64] text-white border-[#4F6A64] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>No Expense</span>
        </button>

        {allowSkip && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode('SKIP')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
              value.mode === 'SKIP'
                ? 'bg-[#6F8A9D] text-white border-[#6F8A9D] shadow-sm'
                : 'bg-white text-[#5D6E73] border-[#AEBFC3] hover:bg-gray-50'
            }`}
          >
            <span>Skip</span>
          </button>
        )}
      </div>

      {/* Expense Form Fields */}
      {value.mode === 'ADD_NOW' && (
        <div className="space-y-3 pt-2 border-t border-[#96AEC2]/30">
          {/* Context Chips */}
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {context.ticketNo && (
              <Badge variant="outline" className="bg-white text-[#546A7A] border-[#96AEC2]">
                Ticket #{context.ticketNo}
              </Badge>
            )}
            {context.customerName && (
              <Badge variant="outline" className="bg-white text-[#546A7A] border-[#96AEC2]">
                {context.customerName}
              </Badge>
            )}
            {context.machineNo && (
              <Badge variant="outline" className="bg-white text-[#546A7A] border-[#96AEC2]">
                S/N: {context.machineNo}
              </Badge>
            )}
          </div>

          {/* Site / Purpose / PO Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <Label className="text-[11px] font-semibold text-[#546A7A]">Site / Place</Label>
              <Input
                value={value.place}
                onChange={(e) => onChange({ ...value, place: e.target.value })}
                placeholder="Customer location / city"
                className="h-8 text-xs bg-white mt-0.5"
                disabled={disabled}
              />
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-[#546A7A]">Purpose</Label>
              <select
                value={value.purpose}
                onChange={(e) => onChange({ ...value, purpose: e.target.value })}
                disabled={disabled}
                className="w-full h-8 text-xs rounded-md border border-input bg-white px-2 mt-0.5 text-[#546A7A]"
              >
                {SITE_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-[11px] font-semibold text-[#546A7A]">PO / SO No (Opt.)</Label>
              <Input
                value={value.poSoNo}
                onChange={(e) => onChange({ ...value, poSoNo: e.target.value })}
                placeholder="Optional if ticket linked"
                className="h-8 text-xs bg-white mt-0.5"
                disabled={disabled}
              />
            </div>
          </div>

          {/* Expense Items Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#546A7A]">
              Expense Items ({value.rows.length})
            </span>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('TRAVELLING')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50 inline-flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" /> Travel
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('DA')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50 inline-flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" /> DA
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('ROOMS')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50 inline-flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" /> Room
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('OTHERS')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50 inline-flex items-center gap-0.5"
              >
                <Plus className="h-3 w-3" /> Misc
              </button>
            </div>
          </div>

          {/* Item Rows */}
          <div className="space-y-3">
            {value.rows.map((row, idx) => {
              const isBike = row.category === 'TRAVELLING' && row.travelMode === 'BIKE';
              const isDirectFareTravel = row.category === 'TRAVELLING' && Boolean(row.travelMode) && !isBike;

              return (
                <div
                  key={row.id}
                  className="p-3 rounded-xl bg-white border border-[#AEBFC3]/60 space-y-2.5 shadow-sm"
                >
                  {/* Category Selector */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateRow(idx, { category: cat.id })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-all ${
                            row.category === cat.id
                              ? 'bg-[#546A7A] text-white border-[#546A7A]'
                              : 'bg-gray-50 text-[#5D6E73] border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                    {value.rows.length > 1 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeRow(idx)}
                        className="text-[#E17F70] hover:text-[#9E3B47] p-1"
                        title="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Travel Mode Selection */}
                  {row.category === 'TRAVELLING' && (
                    <div className="space-y-2 p-2.5 rounded-lg bg-[#AEBFC3]/10 border border-[#AEBFC3]/30">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#546A7A] flex items-center gap-1">
                          {isBike ? <Bike className="h-3.5 w-3.5 text-orange-600" /> : <Car className="h-3.5 w-3.5 text-[#546A7A]" />}
                          Select Travel Mode <span className="text-[#E17F70]">*</span>
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-[#AEBFC3]/40 text-[#5D6E73]">
                          {isBike ? `Bike Rate: ₹${STANDARD_BIKE_RATE}/km (Map)` : 'Direct Fare'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {TRAVEL_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => updateRow(idx, { travelMode: m.id })}
                            className={`px-2 py-1 rounded text-[10px] font-semibold border transition-all ${
                              row.travelMode === m.id
                                ? 'bg-[#4F6A64] text-white border-[#4F6A64]'
                                : 'bg-white text-[#5D6E73] border-gray-200 hover:bg-gray-50'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {/* Bike (₹5/km): Embed the exact InlineMileageMap from /expenses/new */}
                      {isBike && (
                        <div className="pt-1">
                          <InlineMileageMap
                            key={`status-bike-map-${row.id}`}
                            compact={compactMap}
                            fromLocation={row.fromLocation}
                            toLocation={row.toLocation}
                            fromCoords={row.fromCoords}
                            toCoords={row.toCoords}
                            distanceKm={row.distanceKm}
                            isRoundTrip={row.isRoundTrip}
                            ratePerKm={STANDARD_BIKE_RATE}
                            amount={row.amount}
                            onChange={(data: any) => {
                              updateRow(idx, {
                                ...(data.fromLocation !== undefined && { fromLocation: data.fromLocation }),
                                ...(data.fromCoords !== undefined && { fromCoords: data.fromCoords }),
                                ...(data.toLocation !== undefined && { toLocation: data.toLocation }),
                                ...(data.toCoords !== undefined && { toCoords: data.toCoords }),
                                ...(data.distanceKm !== undefined && { distanceKm: data.distanceKm }),
                                ...(data.isRoundTrip !== undefined && { isRoundTrip: data.isRoundTrip }),
                                ...(data.amount !== undefined && { amount: data.amount }),
                              });
                            }}
                          />
                        </div>
                      )}

                      {/* Direct Fare Modes (Car / Auto / Rapido / Metro / Bus / Train / Flight): From & To only */}
                      {isDirectFareTravel && (
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 items-end pt-1">
                          <div>
                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] font-semibold text-[#546A7A]">From (Origin)</Label>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={() => handleUseGpsOrigin(idx)}
                                className="text-[10px] font-semibold text-[#4F6A64] hover:underline inline-flex items-center gap-0.5"
                              >
                                <Navigation className="h-2.5 w-2.5" />
                                Use GPS
                              </button>
                            </div>
                            <Input
                              value={row.fromLocation}
                              onChange={(e) => updateRow(idx, { fromLocation: e.target.value })}
                              placeholder="Origin / Base"
                              className="h-8 text-xs bg-white mt-0.5"
                              disabled={disabled}
                            />
                          </div>

                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              updateRow(idx, {
                                fromLocation: row.toLocation,
                                toLocation: row.fromLocation,
                                fromCoords: row.toCoords,
                                toCoords: row.fromCoords,
                              })
                            }
                            title="Swap From and To"
                            className="h-8 w-8 rounded-md border border-[#AEBFC3]/60 bg-white flex items-center justify-center text-[#546A7A] hover:bg-gray-50 self-end mx-auto"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </button>

                          <div>
                            <Label className="text-[10px] font-semibold text-[#546A7A]">To (Destination)</Label>
                            <Input
                              value={row.toLocation}
                              onChange={(e) => updateRow(idx, { toLocation: e.target.value })}
                              placeholder="Destination / Site"
                              className="h-8 text-xs bg-white mt-0.5"
                              disabled={disabled}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Amount + Merchant + Notes */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <Label className="text-[10px] font-semibold text-[#546A7A]">
                        Amount (₹) {value.submitImmediately && <span className="text-[#E17F70]">*</span>}
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={row.amount}
                        onChange={(e) => updateRow(idx, { amount: e.target.value })}
                        placeholder={value.submitImmediately ? '0' : 'Optional for draft'}
                        className="h-8 text-xs font-bold bg-white mt-0.5"
                        disabled={disabled}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] font-semibold text-[#546A7A]">Merchant / Paid To</Label>
                      <Input
                        value={row.merchant}
                        onChange={(e) => updateRow(idx, { merchant: e.target.value })}
                        placeholder={isBike ? 'e.g. Fuel / Self Bike' : 'e.g. Uber / Hotel / Toll'}
                        className="h-8 text-xs bg-white mt-0.5"
                        disabled={disabled}
                      />
                    </div>
                    <div>
                      <Label className="text-[10px] font-semibold text-[#546A7A]">Notes</Label>
                      <Input
                        value={row.description}
                        onChange={(e) => updateRow(idx, { description: e.target.value })}
                        placeholder="Optional note"
                        className="h-8 text-xs bg-white mt-0.5"
                        disabled={disabled}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Receipt Attachment + Direct Submit vs Draft Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) {
                    onChange({ ...value, receiptFiles: [...value.receiptFiles, ...files] });
                  }
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#96AEC2] text-xs font-semibold text-[#546A7A] hover:bg-gray-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Attach Bill / Receipt
              </button>
              {value.existingReceipts.length > 0 && (
                <span className="text-[11px] font-medium text-[#4F6A64] bg-white px-2 py-1 rounded-md border border-[#82A094]/40">
                  {value.existingReceipts.length} existing bill(s)
                </span>
              )}
              {value.receiptFiles.map((f, fIdx) => (
                <span
                  key={`${f.name}-${fIdx}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#AEBFC3] text-[11px] text-[#546A7A]"
                >
                  <FileText className="h-3 w-3 text-[#6F8A9D]" />
                  <span className="max-w-[110px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...value,
                        receiptFiles: value.receiptFiles.filter((_, idx) => idx !== fIdx),
                      })
                    }
                    className="text-[#E17F70] hover:text-[#9E3B47]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            {allowDraftAtStart ? (
              <div className="inline-flex rounded-lg border border-[#96AEC2] bg-white p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ...value, submitImmediately: true })}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    value.submitImmediately
                      ? 'bg-[#4F6A64] text-white'
                      : 'text-[#5D6E73] hover:text-[#546A7A]'
                  }`}
                >
                  Submit Now
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ...value, submitImmediately: false })}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    !value.submitImmediately
                      ? 'bg-[#CE9F6B] text-white'
                      : 'text-[#5D6E73] hover:text-[#546A7A]'
                  }`}
                >
                  Save Draft (₹ later)
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#546A7A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={value.submitImmediately}
                  onChange={(e) => onChange({ ...value, submitImmediately: e.target.checked })}
                  disabled={disabled}
                  className="rounded border-gray-300"
                />
                <span>Submit directly for approval</span>
              </label>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default InlineStatusExpenseFields;
