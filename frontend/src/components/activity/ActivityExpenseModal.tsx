'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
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
  ExternalLink,
  Coins
} from 'lucide-react';
import api from '@/lib/api';

// Map system ActivityType into Expense SITE_PURPOSES
export const ACTIVITY_TYPE_TO_PURPOSE_MAP: Record<string, string> = {
  'TICKET_WORK': 'Breakdown Maintenance',
  'BD_VISIT': 'Site Survey & Inspection',
  'PO_DISCUSSION': 'Other',
  'SPARE_REPLACEMENT': 'Spare Parts Replacement',
  'TRAVEL': 'Other',
  'TRAINING': 'Customer Training',
  'MEETING': 'Other',
  'MAINTENANCE': 'Preventive Maintenance (AMC)',
  'MAINTENANCE_PLANNED': 'Preventive Maintenance (AMC)',
  'DOCUMENTATION': 'Other',
  'INSTALLATION': 'Installation & Commissioning',
  'REVIEW_MEETING': 'Other',
  'RELOCATION': 'Relocation / Re-installation',
  'OTHER': 'Other',
  'WORK_FROM_HOME': 'Other'
};

export interface ActivityExpenseContext {
  activityId?: number;
  activityType: string;
  activityTitle?: string;
  ticketId?: number | string;
  ticketNo?: string;
  customerName?: string;
  machineNo?: string;
  location?: string;
  fromLocation?: string;
  toLocation?: string;
  distanceKm?: number | string;
  date?: string;
}

interface ActivityExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  context: ActivityExpenseContext;
  onSuccess?: () => void;
}

const BIKE_RATE_PER_KM = 5.0;

export default function ActivityExpenseModal({
  isOpen,
  onClose,
  context,
  onSuccess
}: ActivityExpenseModalProps) {
  const router = useRouter();

  // Calculated or default values
  const defaultPurpose = ACTIVITY_TYPE_TO_PURPOSE_MAP[context.activityType] || 'Other';
  const fromLoc = context.fromLocation || '';
  const toLoc = context.toLocation || context.location || '';
  const initialDistance = context.distanceKm ? String(context.distanceKm) : '';

  const [travelMode, setTravelMode] = useState<'BIKE' | 'CAR' | 'PUBLIC_TRANSPORT' | 'OTHER'>('BIKE');
  const [distanceKm, setDistanceKm] = useState(initialDistance);
  const [dailyAllowance, setDailyAllowance] = useState('150');
  const [otherAmount, setOtherAmount] = useState('');
  const [otherDesc, setOtherDesc] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Mileage calculation
  const parsedKm = parseFloat(distanceKm) || 0;
  const mileageAmount = travelMode === 'BIKE' ? Math.round(parsedKm * BIKE_RATE_PER_KM) : 0;
  const parsedDA = parseFloat(dailyAllowance) || 0;
  const parsedOther = parseFloat(otherAmount) || 0;
  const totalAmount = mileageAmount + parsedDA + parsedOther;

  // 1-Click Fast Submit directly to API
  const handleQuickSubmit = async () => {
    try {
      setIsSubmitting(true);
      const today = context.date || new Date().toISOString().split('T')[0];

      const items: any[] = [];

      // 1. Travel Item
      if (parsedKm > 0 || fromLoc || toLoc) {
        items.push({
          category: 'TRAVELLING',
          amount: mileageAmount > 0 ? mileageAmount : (parsedOther || 100),
          expenseDate: today,
          description: `[Travel: ${travelMode}] ${fromLoc || 'Origin'} -> ${toLoc || 'Destination'} (${parsedKm} km @ ₹${BIKE_RATE_PER_KM}/km)`,
        });
      }

      // 2. Daily Allowance Item
      if (parsedDA > 0) {
        items.push({
          category: 'DA',
          amount: parsedDA,
          expenseDate: today,
          description: `Daily Allowance for ${context.activityTitle || context.activityType}`,
        });
      }

      // 3. Other/Toll/Parking
      if (parsedOther > 0) {
        items.push({
          category: 'OTHERS',
          amount: parsedOther,
          expenseDate: today,
          description: otherDesc || 'Toll, Parking or Local Purchases',
        });
      }

      if (items.length === 0) {
        toast.error('Please enter mileage, allowance, or other expense amount.');
        setIsSubmitting(false);
        return;
      }

      const payload = {
        claimDate: today,
        customer: context.customerName || '',
        location: toLoc || context.location || '',
        ticketNo: context.ticketNo ? String(context.ticketNo) : undefined,
        ticketId: context.ticketId ? Number(context.ticketId) : undefined,
        machineNo: context.machineNo || '',
        purpose: defaultPurpose,
        items
      };

      await api.post('/expenses', payload);
      toast.success('Expense Claim Submitted to your Team Lead for Approval!');
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.warn('Quick submit failed, redirecting to detailed form:', err);
      handleOpenDetailedForm();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Redirect to full form with all fields pre-populated
  const handleOpenDetailedForm = () => {
    const q = new URLSearchParams();
    if (context.ticketNo) q.set('ticketNo', String(context.ticketNo));
    if (context.customerName) q.set('customer', context.customerName);
    if (context.machineNo) q.set('machineNo', context.machineNo);
    if (toLoc) q.set('location', toLoc);
    q.set('purpose', defaultPurpose);
    if (fromLoc) q.set('from', fromLoc);
    if (toLoc) q.set('to', toLoc);
    if (distanceKm) q.set('km', distanceKm);
    q.set('mode', travelMode);
    if (context.activityTitle) q.set('activityTitle', context.activityTitle);

    onClose();
    router.push(`/expenses/new?${q.toString()}`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg mx-4 sm:mx-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 text-indigo-700 rounded-lg">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-gray-900">
                Claim Activity Expense
              </DialogTitle>
              <DialogDescription className="text-xs">
                Auto-filled from your completed activity tracker. Zero double-typing required!
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* Summary Box */}
          <div className="p-3.5 bg-gradient-to-r from-indigo-50/70 to-blue-50/70 border border-indigo-100 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm text-indigo-950 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <span>{context.activityTitle || context.activityType.replace(/_/g, ' ')}</span>
              </div>
              <Badge variant="outline" className="text-xs border-indigo-200 text-indigo-700 bg-white">
                {defaultPurpose}
              </Badge>
            </div>

            <div className="text-xs text-gray-600 space-y-1">
              {context.customerName && (
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-gray-400" />
                  <span>Customer: <strong>{context.customerName}</strong></span>
                  {context.ticketNo && <span className="text-indigo-600 font-mono">({context.ticketNo})</span>}
                </div>
              )}
              {(fromLoc || toLoc) && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-gray-400" />
                  <span className="truncate">
                    Route: <strong>{fromLoc || 'Origin'}</strong> <ArrowRight className="inline h-3 w-3 mx-0.5" /> <strong>{toLoc || 'Site'}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Travel Mode & Mileage */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                <Car className="h-3.5 w-3.5 text-indigo-600" /> Travel / Mileage Mode
              </Label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setTravelMode('BIKE')}
                  className={`px-2.5 py-1 text-xs rounded-md font-medium border transition-all ${
                    travelMode === 'BIKE'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <Bike className="inline h-3 w-3 mr-1" /> Bike (₹5/km)
                </button>
                <button
                  type="button"
                  onClick={() => setTravelMode('CAR')}
                  className={`px-2.5 py-1 text-xs rounded-md font-medium border transition-all ${
                    travelMode === 'CAR'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <Car className="inline h-3 w-3 mr-1" /> Cab / Auto
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="distance" className="text-xs text-gray-600">
                  Approx. Distance (KM)
                </Label>
                <Input
                  id="distance"
                  type="number"
                  placeholder="e.g., 25"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className="h-9 text-sm mt-1"
                />
              </div>

              <div>
                <Label className="text-xs text-gray-600">Mileage Allowance</Label>
                <div className="h-9 px-3 border rounded-md bg-gray-50 flex items-center justify-between text-sm mt-1">
                  <span className="text-gray-500 font-mono">₹</span>
                  <span className="font-semibold text-gray-900">
                    {travelMode === 'BIKE' ? mileageAmount : (parsedOther || 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Daily Allowance (DA) & Misc */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <Label htmlFor="da" className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                <Coins className="h-3.5 w-3.5 text-amber-500" /> Daily Food / DA (₹)
              </Label>
              <Input
                id="da"
                type="number"
                placeholder="150"
                value={dailyAllowance}
                onChange={(e) => setDailyAllowance(e.target.value)}
                className="h-9 text-sm mt-1"
              />
            </div>

            <div>
              <Label htmlFor="other" className="text-xs font-semibold text-gray-700">
                Tolls / Parking / Spares (₹)
              </Label>
              <Input
                id="other"
                type="number"
                placeholder="0"
                value={otherAmount}
                onChange={(e) => setOtherAmount(e.target.value)}
                className="h-9 text-sm mt-1"
              />
            </div>
          </div>

          {/* Total Claim Bar */}
          <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between">
            <div>
              <div className="text-xs text-emerald-800 font-medium">Estimated Claim Total</div>
              <div className="text-xs text-emerald-600">Routes straight to your Team Lead for approval</div>
            </div>
            <div className="text-xl font-bold text-emerald-700">
              ₹{totalAmount}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              onClick={handleQuickSubmit}
              disabled={isSubmitting}
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white h-10 shadow-sm"
            >
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
              {isSubmitting ? 'Submitting Claim...' : '1-Click Submit to Lead'}
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleOpenDetailedForm}
              className="border-gray-300 text-gray-700 hover:bg-gray-50 h-10 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5 mr-1" />
              Open Full Form (Attach Bills)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
