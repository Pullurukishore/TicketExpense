'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Ticket as TicketIcon,
  Search,
  MapPin,
  Wrench,
  Receipt,
  Navigation,
  RefreshCw,
  Building2,
  Clock,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Pause,
  Play,
} from 'lucide-react';
import { apiClient } from '@/lib/api/api-client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/tickets/StatusBadge';
import { PriorityBadge } from '@/components/tickets/PriorityBadge';
import TicketStatusDialogWithLocation from '@/components/tickets/TicketStatusDialogWithLocation';
import WorkExpenseLinker, { WorkExpenseContext } from '@/components/expenses/WorkExpenseLinker';
import { useLiveTicketTracking } from '@/hooks/useLiveTicketTracking';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

type FilterTab = 'ALL' | 'ACTIVE_ONSITE' | 'ASSIGNED' | 'COMPLETED' | 'EXPENSE_PENDING';

export default function ServicePersonTicketsPage() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('ALL');

  const [selectedStatusTicket, setSelectedStatusTicket] = useState<any | null>(null);
  const [expenseTicket, setExpenseTicket] = useState<any | null>(null);

  const fetchTickets = useCallback(async (manual = false) => {
    try {
      if (manual) setRefreshing(true);
      else setLoading(true);
      const res = (await apiClient.get('/tickets?limit=100')) as any;
      const data = res?.data?.data || res?.data || res?.tickets || [];
      setTickets(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Failed to load assigned tickets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchTickets(false);
  }, [fetchTickets]);

  const { activeTickets: liveTrackedTickets, isSharing, isPaused, setIsPaused, lastPingAt, pingNow } =
    useLiveTicketTracking(tickets);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hit =
          String(t.ticketNumber ?? t.id).toLowerCase().includes(q) ||
          (t.title || '').toLowerCase().includes(q) ||
          (t.customer?.companyName || '').toLowerCase().includes(q) ||
          (t.asset?.serialNo || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (tab === 'ACTIVE_ONSITE') {
        return ['IN_PROGRESS', 'ONSITE_VISIT_STARTED', 'ONSITE_VISIT_REACHED', 'ONSITE_VISIT_IN_PROGRESS'].includes(
          t.status
        );
      }
      if (tab === 'ASSIGNED') {
        return ['ASSIGNED', 'ONSITE_VISIT', 'ONSITE_VISIT_PLANNED'].includes(t.status);
      }
      if (tab === 'COMPLETED') {
        return ['ONSITE_VISIT_RESOLVED', 'ONSITE_VISIT_COMPLETED', 'RESOLVED', 'CLOSED_PENDING', 'CLOSED'].includes(
          t.status
        );
      }
      if (tab === 'EXPENSE_PENDING') {
        return (
          (t.expenseResolutionStatus === 'UNRESOLVED' || t.expenseResolutionStatus === 'REMIND_LATER') &&
          !['OPEN', 'CANCELLED'].includes(t.status)
        );
      }
      return true;
    });
  }, [tickets, search, tab]);

  const expenseContext: WorkExpenseContext | null = expenseTicket
    ? {
        ticketId: expenseTicket.id,
        ticketNo: expenseTicket.ticketNumber ? String(expenseTicket.ticketNumber) : String(expenseTicket.id),
        customerId: expenseTicket.customer?.id,
        customerName: expenseTicket.customer?.companyName || '',
        assetId: expenseTicket.asset?.id,
        machineNo: expenseTicket.asset?.serialNo || '',
        location: expenseTicket.customer?.address || expenseTicket.asset?.location || '',
        toLocation: expenseTicket.customer?.address || expenseTicket.liveLocationAddress || '',
        poSoNo: expenseTicket.poNumber || '',
        zone: expenseTicket.zone?.name || '',
        activityTitle: expenseTicket.title || `Ticket #${expenseTicket.ticketNumber ?? expenseTicket.id}`,
        purpose: 'Breakdown Maintenance',
      }
    : null;

  return (
    <div className="min-h-screen bg-[#AEBFC3]/10 p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#546A7A] via-[#6F8A9D] to-[#4F6A64] p-5 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
            <TicketIcon className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">My Tickets</h1>
            <p className="text-xs sm:text-sm text-white/80">
              Update onsite status, share live GPS, and link expenses directly — zero double entry
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fetchTickets(true)}
            disabled={refreshing}
            className="bg-white/20 hover:bg-white/30 text-white border-0"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Live Location Sharing Banner */}
      {liveTrackedTickets.length > 0 && (
        <div className="rounded-xl p-3.5 bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-900">
            <span className={`w-2.5 h-2.5 rounded-full ${isSharing ? 'bg-emerald-500 animate-ping' : 'bg-amber-500'}`} />
            <div className="text-xs sm:text-sm font-medium">
              {isSharing
                ? `Live GPS sharing active for ${liveTrackedTickets.length} active ticket${liveTrackedTickets.length > 1 ? 's' : ''}`
                : 'Live GPS sharing paused'}
              {lastPingAt && (
                <span className="text-emerald-700 font-normal ml-2">
                  (Last ping {formatDistanceToNow(lastPingAt, { addSuffix: true })})
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={pingNow} className="h-8 text-xs bg-white">
              <Navigation className="h-3.5 w-3.5 mr-1" />
              Ping Now
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsPaused(!isPaused)}
              className="h-8 text-xs bg-white"
            >
              {isPaused ? <Play className="h-3.5 w-3.5 mr-1" /> : <Pause className="h-3.5 w-3.5 mr-1" />}
              {isPaused ? 'Resume' : 'Pause'}
            </Button>
          </div>
        </div>
      )}

      {/* Search & Filter Tabs */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#757777]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket #, customer, serial no..."
            className="pl-9 bg-white"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: `All (${tickets.length})` },
            { id: 'ACTIVE_ONSITE', label: 'Active / Onsite' },
            { id: 'ASSIGNED', label: 'Assigned' },
            { id: 'COMPLETED', label: 'Completed' },
            { id: 'EXPENSE_PENDING', label: 'Pending Expense' },
          ].map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={tab === item.id ? 'default' : 'outline'}
              onClick={() => setTab(item.id as FilterTab)}
              className={tab === item.id ? 'bg-[#546A7A] text-white' : 'bg-white'}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Tickets List */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-[#546A7A]" />
        </div>
      ) : filteredTickets.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-[#757777]">
            No matching tickets found.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTickets.map((ticket) => {
            const claimsCount = ticket._count?.expenseClaims || 0;
            const resStatus = ticket.expenseResolutionStatus || 'UNRESOLVED';

            return (
              <Card key={ticket.id} className="border-0 shadow-md hover:shadow-lg transition-shadow bg-white overflow-hidden">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/service-person/tickets/${ticket.id}`}
                        className="font-mono font-bold text-sm text-[#6F8A9D] hover:underline"
                      >
                        #{ticket.ticketNumber ?? ticket.id}
                      </Link>
                      <h3 className="font-bold text-[#546A7A] text-base leading-snug line-clamp-2 mt-0.5">
                        {ticket.title}
                      </h3>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <StatusBadge status={ticket.status} />
                      <PriorityBadge priority={ticket.priority} />
                    </div>
                  </div>

                  <div className="text-xs text-[#5D6E73] space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[#6F8A9D] shrink-0" />
                      <span className="font-medium truncate">{ticket.customer?.companyName || 'N/A'}</span>
                      {ticket.asset?.serialNo && (
                        <span className="font-mono text-[11px] bg-[#AEBFC3]/15 px-1.5 py-0.5 rounded">
                          {ticket.asset.serialNo}
                        </span>
                      )}
                    </div>
                    {ticket.customer?.address && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#E17F70] shrink-0" />
                        <span className="truncate">{ticket.customer.address}</span>
                      </div>
                    )}
                    {ticket.isLiveTrackingActive && ticket.liveLocationUpdatedAt && (
                      <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                        <Navigation className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Live GPS • {formatDistanceToNow(new Date(ticket.liveLocationUpdatedAt), { addSuffix: true })}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Expense & Field Resolution Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                    <div>
                      {claimsCount > 0 || resStatus === 'CLAIMED' ? (
                        <Badge className="bg-emerald-100 text-emerald-800 border-0 text-[11px]">
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          {claimsCount || 1} Expense Linked
                        </Badge>
                      ) : resStatus === 'NO_EXPENSE' ? (
                        <Badge variant="outline" className="text-[11px] text-[#4F6A64]">
                          No Expense
                        </Badge>
                      ) : resStatus === 'REMIND_LATER' ? (
                        <Badge className="bg-amber-100 text-amber-800 border-0 text-[11px]">
                          <Clock className="h-3 w-3 mr-1" />
                          Bill Pending Today
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[11px] text-[#757777]">
                          Expense Not Logged
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setExpenseTicket(ticket)}
                        className="h-8 text-xs border-[#82A094] text-[#4F6A64] hover:bg-[#82A094]/10"
                      >
                        <Receipt className="h-3.5 w-3.5 mr-1" />
                        Expense
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setSelectedStatusTicket(ticket)}
                        className="h-8 text-xs bg-[#6F8A9D] hover:bg-[#546A7A] text-white"
                      >
                        <Wrench className="h-3.5 w-3.5 mr-1" />
                        Status
                      </Button>
                      <Link href={`/service-person/tickets/${ticket.id}`}>
                        <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Status + Inline Expense Completion Dialog */}
      <TicketStatusDialogWithLocation
        ticket={
          selectedStatusTicket
            ? {
                id: selectedStatusTicket.id,
                ticketNumber: selectedStatusTicket.ticketNumber,
                title: selectedStatusTicket.title,
                status: selectedStatusTicket.status,
                priority: selectedStatusTicket.priority,
                poNumber: selectedStatusTicket.poNumber,
                zone: selectedStatusTicket.zone,
                customer: selectedStatusTicket.customer,
                asset: selectedStatusTicket.asset ? {
                  ...selectedStatusTicket.asset,
                  serialNumber: selectedStatusTicket.asset.serialNo || selectedStatusTicket.asset.serialNumber || 'N/A',
                } : undefined,
                expenseResolutionStatus: selectedStatusTicket.expenseResolutionStatus,
                _count: selectedStatusTicket._count,
              }
            : null
        }
        isOpen={Boolean(selectedStatusTicket)}
        onClose={() => setSelectedStatusTicket(null)}
        onStatusUpdate={() => fetchTickets(true)}
      />

      {/* Direct Add / Link Expense Modal */}
      {expenseContext && (
        <WorkExpenseLinker
          isOpen={Boolean(expenseTicket)}
          onClose={() => setExpenseTicket(null)}
          context={expenseContext}
          onSuccess={() => fetchTickets(true)}
        />
      )}
    </div>
  );
}
