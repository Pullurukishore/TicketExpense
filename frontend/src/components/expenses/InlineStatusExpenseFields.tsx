'use client';

import React, { useState, useRef, useMemo } from 'react';
import {
  Receipt,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Trash2,
  Upload,
  Loader2,
  Navigation,
  Sparkles,
  FileText,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { expenseService } from '@/services/expense.service';
import { searchPlaces, getDrivingRoute } from '@/lib/mapbox';
import {
  STANDARD_BIKE_RATE,
  ACTIVITY_TYPE_TO_PURPOSE_MAP,
  WorkExpenseContext,
} from '@/components/expenses/WorkExpenseLinker';

export type StatusExpenseMode = 'SKIP' | 'ADD_NOW' | 'NO_EXPENSE' | 'REMIND_LATER';

export interface InlineExpenseRowDraft {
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

export interface InlineExpenseDraftState {
  mode: StatusExpenseMode;
  purpose: string;
  poSoNo: string;
  place: string;
  submitImmediately: boolean;
  rows: InlineExpenseRowDraft[];
  receiptFiles: File[];
}

const CATEGORIES = [
  { id: 'TRAVELLING', label: 'Travel' },
  { id: 'DA', label: 'DA / Food' },
  { id: 'ROOMS', label: 'Rooms' },
  { id: 'OTHERS', label: 'Toll / Misc' },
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

export function createInitialInlineExpenseDraft(
  context: WorkExpenseContext = {},
  isCompletionStatus = false,
  capturedAddress?: string
): InlineExpenseDraftState {
  const defaultPurpose =
    context.purpose ||
    (context.activityType ? ACTIVITY_TYPE_TO_PURPOSE_MAP[context.activityType] : '') ||
    'Breakdown Maintenance';

  const kmStr = context.distanceKm ? String(context.distanceKm) : '';
  const kmNum = parseFloat(kmStr) || 0;
  const initialAmt = kmNum > 0 ? String(Math.round(kmNum * STANDARD_BIKE_RATE)) : '';

  return {
    mode: isCompletionStatus ? 'NO_EXPENSE' : 'SKIP',
    purpose: defaultPurpose,
    poSoNo: context.poSoNo || '',
    place: context.location || context.toLocation || capturedAddress || '',
    submitImmediately: true,
    rows: [
      {
        id: 1,
        category: 'TRAVELLING',
        travelMode: 'BIKE',
        fromLocation: context.fromLocation || capturedAddress || '',
        toLocation: context.toLocation || context.location || '',
        distanceKm: kmStr,
        isRoundTrip: false,
        amount: initialAmt,
        merchant: '',
        description: '',
      },
    ],
    receiptFiles: [],
  };
}

export function validateInlineExpenseDraft(draft: InlineExpenseDraftState): string | null {
  if (draft.mode !== 'ADD_NOW') return null;

  const validRows = draft.rows.filter((r) => (parseFloat(r.amount) || 0) > 0);
  if (validRows.length === 0) {
    return 'Please enter at least one expense item amount greater than ₹0 (or choose Skip / No Expense).';
  }
  return null;
}

function buildRowDescription(r: InlineExpenseRowDraft, context: WorkExpenseContext): string {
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

  if (draft.mode === 'NO_EXPENSE' || draft.mode === 'REMIND_LATER') {
    if (context.ticketId) {
      await expenseService.setTicketExpenseResolution(context.ticketId, draft.mode).catch(() => null);
    } else if (effectiveActivityLogId) {
      await expenseService.setActivityExpenseResolution(effectiveActivityLogId, draft.mode).catch(() => null);
    }
    return {};
  }

  if (draft.mode !== 'ADD_NOW') {
    return {};
  }

  const validRows = draft.rows.filter((r) => (parseFloat(r.amount) || 0) > 0);
  if (validRows.length === 0) {
    return {};
  }

  let combinedReceipts: string | null = null;
  if (draft.receiptFiles.length > 0) {
    const compressed = await Promise.all(draft.receiptFiles.map(compressReceiptFile));
    try {
      const uploadRes = await expenseService.uploadReceipts(compressed);
      if (Array.isArray(uploadRes?.files) && uploadRes.files.length > 0) {
        combinedReceipts = uploadRes.files.map((f: any) => f.url).filter(Boolean).join(',') || null;
      }
    } catch {
      const urls: string[] = [];
      for (const file of compressed) {
        const single = await expenseService.uploadReceipt(file).catch(() => null);
        if (single?.url) urls.push(single.url);
      }
      combinedReceipts = urls.join(',') || null;
    }
  }

  const effectiveDate = context.date || new Date().toISOString().split('T')[0];
  const resolvedPlace = draft.place.trim() || fallbackLocation || context.location || context.toLocation || '';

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
    submitImmediately: draft.submitImmediately,
    items: validRows.map((r) => {
      const baseKm = parseFloat(r.distanceKm) || 0;
      const effectiveKm = r.isRoundTrip ? baseKm * 2 : baseKm;
      return {
        category: r.category,
        amount: parseFloat(r.amount),
        expenseDate: effectiveDate,
        description: buildRowDescription(r, context),
        travelMode: r.category === 'TRAVELLING' ? r.travelMode || null : null,
        fromLocation: r.category === 'TRAVELLING' ? r.fromLocation.trim() || null : null,
        toLocation: r.category === 'TRAVELLING' ? r.toLocation.trim() || null : null,
        distanceKm: r.category === 'TRAVELLING' && effectiveKm > 0 ? effectiveKm : null,
        isRoundTrip: r.category === 'TRAVELLING' ? r.isRoundTrip : false,
        merchant: r.merchant.trim() || null,
        receiptUrl: combinedReceipts,
      };
    }),
  };

  const createdClaim = await expenseService.createExpense(payload);
  return { createdClaim };
}

interface InlineStatusExpenseFieldsProps {
  value: InlineExpenseDraftState;
  onChange: (next: InlineExpenseDraftState) => void;
  context: WorkExpenseContext;
  isCompletionStatus?: boolean;
  capturedLocation?: { latitude: number; longitude: number; address?: string } | null;
  linkedCount?: number;
  disabled?: boolean;
}

export function InlineStatusExpenseFields({
  value,
  onChange,
  context,
  isCompletionStatus = false,
  capturedLocation,
  linkedCount = 0,
  disabled = false,
}: InlineStatusExpenseFieldsProps) {
  const [routingRowIndex, setRoutingRowIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalAmount = useMemo(
    () => value.rows.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0),
    [value.rows]
  );

  const setMode = (mode: StatusExpenseMode) => {
    onChange({ ...value, mode });
  };

  const updateRow = (index: number, patch: Partial<InlineExpenseRowDraft>) => {
    const nextRows = [...value.rows];
    const current = { ...nextRows[index], ...patch };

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

    nextRows[index] = current;
    onChange({ ...value, rows: nextRows });
  };

  const addRow = (category: InlineExpenseRowDraft['category']) => {
    onChange({
      ...value,
      rows: [
        ...value.rows,
        {
          id: Date.now() + Math.floor(Math.random() * 1000),
          category,
          travelMode: category === 'TRAVELLING' ? 'BIKE' : '',
          fromLocation: category === 'TRAVELLING' ? capturedLocation?.address || '' : '',
          toLocation: category === 'TRAVELLING' ? context.toLocation || context.location || '' : '',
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
      updateRow(index, { fromLocation: gpsLabel });
      return;
    }
    if (typeof window !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          updateRow(index, {
            fromLocation: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
          });
        },
        () => toast.error('Unable to read current GPS coordinates')
      );
    }
  };

  const handleAutoCalcRoute = async (index: number) => {
    const row = value.rows[index];
    if (!row) return;
    setRoutingRowIndex(index);
    try {
      let fromCoords: [number, number] | null = capturedLocation
        ? [capturedLocation.longitude, capturedLocation.latitude]
        : context.fromCoords || null;

      if (row.fromLocation.trim() && (!capturedLocation || row.fromLocation !== capturedLocation.address)) {
        const coordMatch = row.fromLocation.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (coordMatch) {
          fromCoords = [parseFloat(coordMatch[2]), parseFloat(coordMatch[1])];
        } else {
          const hits = await searchPlaces(row.fromLocation);
          if (hits?.[0]?.coords) fromCoords = hits[0].coords;
        }
      }

      let toCoords: [number, number] | null = context.toCoords || null;
      const toQuery = row.toLocation.trim() || context.toLocation || context.location || '';
      if (toQuery) {
        const coordMatch = toQuery.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (coordMatch) {
          toCoords = [parseFloat(coordMatch[2]), parseFloat(coordMatch[1])];
        } else {
          const hits = await searchPlaces(toQuery);
          if (hits?.[0]?.coords) toCoords = hits[0].coords;
        }
      }

      if (!fromCoords || !toCoords) {
        toast.info('Enter valid From & To addresses (or capture GPS) to calculate KM automatically.');
        return;
      }

      const routeData: any = await getDrivingRoute(fromCoords, toCoords);
      const km = parseFloat(routeData?.routes?.[0]?.distanceKm || '0');
      if (km > 0) {
        const kmStr = km.toFixed(1);
        const effectiveKm = row.isRoundTrip ? km * 2 : km;
        const patch: Partial<InlineExpenseRowDraft> = { distanceKm: kmStr };
        if (row.travelMode === 'BIKE') {
          patch.amount = String(Math.round(effectiveKm * STANDARD_BIKE_RATE));
        }
        updateRow(index, patch);
        toast.success(`Route distance: ${kmStr} km`);
      }
    } catch {
      toast.info('Could not fetch route distance; you can enter KM or ₹ amount directly.');
    } finally {
      setRoutingRowIndex(null);
    }
  };

  return (
    <div className="rounded-xl border border-[#96AEC2]/60 bg-[#96AEC2]/10 p-3.5 space-y-3">
      {/* Header & Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#546A7A]" />
          <span className="text-xs font-bold text-[#546A7A]">
            {isCompletionStatus ? 'Work Expense Resolution' : 'Add Expense with This Status (Optional)'}
          </span>
          {linkedCount > 0 && (
            <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-[10px]">
              {linkedCount} linked
            </Badge>
          )}
        </div>
        {value.mode === 'ADD_NOW' && totalAmount > 0 && (
          <span className="text-xs font-extrabold text-[#4F6A64] bg-white px-2.5 py-0.5 rounded-full border border-[#82A094]/40">
            Total: ₹{totalAmount.toLocaleString('en-IN')}
          </span>
        )}
      </div>

      {/* Choice Pills */}
      <div className={`grid gap-2 ${isCompletionStatus ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setMode(isCompletionStatus ? 'NO_EXPENSE' : 'SKIP')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
            value.mode === 'SKIP' || value.mode === 'NO_EXPENSE'
              ? 'bg-[#4F6A64] text-white border-[#4F6A64] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{isCompletionStatus ? 'No Expense' : 'Skip for Now'}</span>
        </button>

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
          <span>+ Add Expense Fields</span>
        </button>

        {isCompletionStatus && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode('REMIND_LATER')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
              value.mode === 'REMIND_LATER'
                ? 'bg-[#CE9F6B] text-white border-[#CE9F6B] shadow-sm'
                : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Bill Pending (Today)</span>
          </button>
        )}
      </div>

      {/* Expandable Inline Expense Form Fields inside Status Popup */}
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
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50"
              >
                + Travel
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('DA')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50"
              >
                + DA
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('ROOMS')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50"
              >
                + Room
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => addRow('OTHERS')}
                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-[#96AEC2] text-[#546A7A] hover:bg-gray-50"
              >
                + Misc
              </button>
            </div>
          </div>

          {/* Item Rows */}
          <div className="space-y-2.5">
            {value.rows.map((row, idx) => (
              <div
                key={row.id}
                className="p-3 rounded-xl bg-white border border-[#AEBFC3]/60 space-y-2.5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => updateRow(idx, { category: cat.id })}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-all ${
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

                {/* Travel Route Fields */}
                {row.category === 'TRAVELLING' && (
                  <div className="space-y-2 p-2 rounded-lg bg-[#AEBFC3]/10 border border-[#AEBFC3]/30">
                    <div className="flex flex-wrap gap-1">
                      {TRAVEL_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => updateRow(idx, { travelMode: m.id })}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            row.travelMode === m.id
                              ? 'bg-[#4F6A64] text-white border-[#4F6A64]'
                              : 'bg-white text-[#5D6E73] border-gray-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <Label className="text-[10px] font-semibold text-[#546A7A]">From</Label>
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
                      <div>
                        <div className="flex items-center justify-between">
                          <Label className="text-[10px] font-semibold text-[#546A7A]">To (Customer Site)</Label>
                          <button
                            type="button"
                            disabled={disabled || routingRowIndex === idx}
                            onClick={() => handleAutoCalcRoute(idx)}
                            className="text-[10px] font-semibold text-[#546A7A] hover:underline inline-flex items-center gap-0.5"
                          >
                            {routingRowIndex === idx ? (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-2.5 w-2.5" />
                            )}
                            Auto KM
                          </button>
                        </div>
                        <Input
                          value={row.toLocation}
                          onChange={(e) => updateRow(idx, { toLocation: e.target.value })}
                          placeholder="Destination / Site"
                          className="h-8 text-xs bg-white mt-0.5"
                          disabled={disabled}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 items-center">
                      <div>
                        <Label className="text-[10px] font-semibold text-[#546A7A]">Distance (km)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.1"
                          value={row.distanceKm}
                          onChange={(e) => updateRow(idx, { distanceKm: e.target.value })}
                          placeholder="e.g. 24"
                          className="h-8 text-xs bg-white mt-0.5"
                          disabled={disabled}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-[#546A7A] font-medium pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.isRoundTrip}
                          onChange={(e) => updateRow(idx, { isRoundTrip: e.target.checked })}
                          disabled={disabled}
                          className="rounded border-gray-300"
                        />
                        <span>Round Trip (2×)</span>
                      </label>
                    </div>
                  </div>
                )}

                {/* Amount + Merchant + Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-[10px] font-semibold text-[#546A7A]">
                      Amount (₹) <span className="text-[#E17F70]">*</span>
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={row.amount}
                      onChange={(e) => updateRow(idx, { amount: e.target.value })}
                      placeholder="0"
                      className="h-8 text-xs font-bold bg-white mt-0.5"
                      disabled={disabled}
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] font-semibold text-[#546A7A]">Merchant / Paid To</Label>
                    <Input
                      value={row.merchant}
                      onChange={(e) => updateRow(idx, { merchant: e.target.value })}
                      placeholder="e.g. Fuel / Hotel / Toll"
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
            ))}
          </div>

          {/* Receipt / Bill File Attachment + Direct Submit Checkbox */}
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
          </div>
        </div>
      )}
    </div>
  );
}

export default InlineStatusExpenseFields;
