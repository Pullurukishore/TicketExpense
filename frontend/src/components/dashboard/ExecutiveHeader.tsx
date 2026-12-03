'use client';

import React from 'react';
import { RefreshCw, BarChart3, Calendar, Clock, Users, Wrench, Building2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import CreateTicketButton from '@/components/tickets/CreateTicketButton';

interface ExecutiveHeaderProps {
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  // Optional stats to display
  stats?: {
    totalCustomers?: number;
    totalServicePersons?: number;
    totalServiceZones?: number;
    totalZoneUsers?: number;
    totalZoneManagers?: number;
  };
}

export default function ExecutiveHeader({ 
  isRefreshing, 
  onRefresh,
  stats 
}: ExecutiveHeaderProps) {
  return (
    <div className="mb-4">
      {/* Compact Executive Header Bar */}
      <div className="relative bg-white/95 backdrop-blur-xl rounded-xl shadow-sm border border-[#96AEC2]/25 overflow-hidden px-4 py-3 sm:px-5 sm:py-3.5">
        {/* Decorative gradient top bar */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#E17F70] via-[#CE9F6B] to-[#82A094]"></div>
        
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-2.5">
              {/* Compact icon */}
              <div className="p-2 bg-gradient-to-br from-[#E17F70] to-[#9E3B47] rounded-lg shadow-sm">
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-lg sm:text-xl font-bold bg-gradient-to-r from-[#9E3B47] via-[#E17F70] to-[#CE9F6B] bg-clip-text text-transparent leading-tight">
                    Admin Dashboard
                  </h1>
                  <Sparkles className="w-4 h-4 text-[#E17F70]" />
                </div>
                <p className="text-[#5D6E73] text-xs font-medium">Real-time Operations & Field Service Intelligence</p>
              </div>
            </div>

            {/* Compact Live Metadata & Quick Counts */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5D6E73]">
              <div className="flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md">
                <Calendar className="w-3 h-3 text-[#9E3B47]" />
                <span className="font-medium">
                  {new Date().toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </div>
              <div className="flex items-center gap-1 bg-[#82A094]/10 text-[#4F6A64] px-2 py-0.5 rounded-md">
                <Clock className="w-3 h-3 text-[#82A094]" />
                <span className="font-medium">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                {isRefreshing && <RefreshCw className="w-2.5 h-2.5 ml-0.5 animate-spin text-[#E17F70]" />}
              </div>

              {stats && (stats.totalCustomers || stats.totalServicePersons || stats.totalServiceZones || stats.totalZoneUsers) ? (
                <>
                  {stats.totalCustomers !== undefined && stats.totalCustomers > 0 && (
                    <div className="flex items-center gap-1 bg-[#E17F70]/10 px-2 py-0.5 rounded-md border border-[#E17F70]/20">
                      <Users className="h-3 w-3 text-[#9E3B47]" />
                      <span className="font-bold text-[#9E3B47]">{stats.totalCustomers}</span>
                      <span className="text-[#5D6E73]">Customers</span>
                    </div>
                  )}
                  {stats.totalZoneUsers !== undefined && stats.totalZoneUsers > 0 && (
                    <div className="flex items-center gap-1 bg-[#6F8A9D]/10 px-2 py-0.5 rounded-md border border-[#6F8A9D]/20">
                      <Users className="h-3 w-3 text-[#546A7A]" />
                      <span className="font-bold text-[#546A7A]">{stats.totalZoneUsers}</span>
                      <span className="text-[#5D6E73]">Zone Users</span>
                    </div>
                  )}
                  {stats.totalServicePersons !== undefined && stats.totalServicePersons > 0 && (
                    <div className="flex items-center gap-1 bg-[#82A094]/10 px-2 py-0.5 rounded-md border border-[#82A094]/20">
                      <Wrench className="h-3 w-3 text-[#4F6A64]" />
                      <span className="font-bold text-[#4F6A64]">{stats.totalServicePersons}</span>
                      <span className="text-[#5D6E73]">Techs</span>
                    </div>
                  )}
                  {stats.totalServiceZones !== undefined && stats.totalServiceZones > 0 && (
                    <div className="flex items-center gap-1 bg-[#A2B9AF]/15 px-2 py-0.5 rounded-md border border-[#A2B9AF]/25">
                      <Building2 className="h-3 w-3 text-[#4F6A64]" />
                      <span className="font-bold text-[#4F6A64]">{stats.totalServiceZones}</span>
                      <span className="text-[#5D6E73]">Zones</span>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>

          {/* Action buttons - Compact */}
          <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
            <CreateTicketButton 
              className="bg-gradient-to-r from-[#E17F70] to-[#9E3B47] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow-md transition-all rounded-lg px-3.5 py-1.5 h-8 sm:h-9"
            >
              New Ticket
            </CreateTicketButton>
            <Button
              onClick={onRefresh}
              variant="outline"
              size="sm"
              className="border border-[#96AEC2]/30 bg-white hover:bg-[#96AEC2]/10 text-[#546A7A] text-xs sm:text-sm font-medium shadow-sm rounded-lg px-3 h-8 sm:h-9"
              disabled={isRefreshing}
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
