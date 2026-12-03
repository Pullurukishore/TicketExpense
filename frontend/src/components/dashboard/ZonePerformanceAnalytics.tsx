"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { 
  MapPin,
  Building2,
  Users,
  Ticket,
  Activity,
  Globe,
  RefreshCw,
  Award,
  Star,
  Clock,
  Timer,
  TrendingUp,
  BarChart3,
  Sparkles,
  Zap,
  Target,
  Server
} from "lucide-react";
import { formatNumber } from "./utils";
import type { DashboardData } from "./types";

interface ZonePerformanceAnalyticsProps {
  dashboardData: Partial<DashboardData>;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
}

// Helper function to get real zone-specific resolution time from backend data
const getZoneResolutionTime = (zone: any) => {
  return zone.avgResolutionTimeHours || 0;
};

// Helper function to format resolution time
const formatResolutionTime = (hours: number) => {
  if (hours === 0) return '0h';
  
  const totalMinutes = Math.round(hours * 60);
  const days = Math.floor(totalMinutes / (24 * 60));
  const remainingMinutes = totalMinutes % (24 * 60);
  const displayHours = Math.floor(remainingMinutes / 60);
  const displayMinutes = remainingMinutes % 60;
  
  if (days > 0) {
    if (displayHours > 0) return `${days}d ${displayHours}h`;
    return `${days}d`;
  }
  
  if (displayHours > 0) {
    if (displayMinutes > 0) return `${displayHours}h ${displayMinutes}m`;
    return `${displayHours}h`;
  }
  
  return `${displayMinutes}m`;
};

// Helper function to get resolution time performance level
const getResolutionTimePerformance = (hours: number) => {
  if (hours === 0) return { level: 'No Data', color: 'from-[#92A2A5] to-[#757777]', textClass: 'text-[#5D6E73]', bgClass: 'bg-[#AEBFC3]/20', dotColor: 'bg-[#92A2A5]' };
  if (hours <= 24) return { level: 'Excellent', color: 'from-[#82A094] to-[#82A094]', textClass: 'text-[#4F6A64]', bgClass: 'bg-[#82A094]/20', dotColor: 'bg-[#82A094]/100' };
  if (hours <= 48) return { level: 'Good', color: 'from-[#CE9F6B] to-[#CE9F6B]', textClass: 'text-[#976E44]', bgClass: 'bg-[#CE9F6B]/20', dotColor: 'bg-[#CE9F6B]/100' };
  return { level: 'Needs Work', color: 'from-rose-400 to-[#E17F70]', textClass: 'text-[#9E3B47]', bgClass: 'bg-[#EEC1BF]/20', dotColor: 'bg-[#EEC1BF]/100' };
};

// Zone card gradient colors
const zoneGradients = [
  'from-[#6F8A9D] via-[#6F8A9D] to-[#6F8A9D]',
  'from-[#82A094] via-[#82A094] to-[#6F8A9D]',
  'from-[#CE9F6B] via-rose-500 to-[#E17F70]',
  'from-[#6F8A9D] via-[#6F8A9D] to-[#E17F70]',
  'from-[#6F8A9D] via-[#6F8A9D] to-[#6F8A9D]',
  'from-[#E17F70] via-pink-500 to-[#6F8A9D]',
];

export default function ZonePerformanceAnalytics({ 
  dashboardData, 
  isRefreshing, 
  onRefresh 
}: ZonePerformanceAnalyticsProps) {

  if (!dashboardData?.adminStats?.zoneWiseTickets?.length) {
    return null;
  }

  const zones = dashboardData.adminStats.zoneWiseTickets;
  const totalZoneTickets = zones.reduce((sum, zone) => sum + zone.totalTickets, 0);
  const totalZoneStaff = zones.reduce((sum, zone) => sum + zone.servicePersonCount, 0);
  const avgTicketsPerZone = zones.length > 0 ? Math.round(totalZoneTickets / zones.length) : 0;
  const staffedZones = zones.filter(z => z.servicePersonCount > 0).length;

  // Sort zones by resolution time (fastest first)
  const sortedByResolution = [...zones]
    .filter(z => z.servicePersonCount > 0 && getZoneResolutionTime(z) > 0)
    .sort((a, b) => getZoneResolutionTime(a) - getZoneResolutionTime(b));

  return (
      <Card className="relative overflow-hidden bg-white border border-[#96AEC2]/20 shadow-sm rounded-xl">
        {/* Simplified Background */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 bg-[#96AEC2]/5 rounded-full blur-3xl transform-gpu" />
          <div className="absolute -bottom-32 -left-32 w-64 h-64 bg-[#CE9F6B]/5 rounded-full blur-3xl transform-gpu" />
        </div>
        
        <CardHeader className="relative z-10 px-4 py-3 pb-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <div className="p-1.5 bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded-lg shadow-sm">
                  <MapPin className="w-4 h-4 text-white" />
                </div>
                <span className="text-[#546A7A]">Zone Analytics</span>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5 text-[#757777] ml-9">
                Geographic performance and service coverage insights
              </CardDescription>
            </div>
            
            <div className="flex items-center gap-2 ml-9 sm:ml-0">
              <Badge className="bg-gradient-to-r from-[#6F8A9D] to-[#546A7A] text-white border-0 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
                <Globe className="w-3 h-3 mr-1" />
                {zones.length} Zones
              </Badge>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={onRefresh} 
                disabled={isRefreshing}
                className="bg-white hover:bg-[#96AEC2]/10 border-[#96AEC2] text-[#546A7A] shadow-sm h-7 w-7 p-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        
        <CardContent className="relative z-10 px-4 pb-4 space-y-4">
          {/* Quick Stats Row - Compact FinTech Style */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Total Tickets in Zones */}
            <div className="relative overflow-hidden bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded-xl px-3.5 py-2.5 shadow-sm group hover:shadow-md transition-all">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/85">Zone Tickets</span>
                <div className="w-6 h-6 rounded-md bg-white/15 flex items-center justify-center">
                  <Ticket className="w-3.5 h-3.5 text-white" />
                </div>
              </div>
              <p className="text-lg sm:text-xl font-bold text-white leading-tight tabular-nums">{totalZoneTickets}</p>
              <p className="text-[10px] text-white/70 mt-0.5">across all zones</p>
            </div>
            
            {/* Avg per Zone */}
            <div className="relative overflow-hidden bg-gradient-to-br from-[#546A7A] to-[#3D4E53] rounded-xl px-3.5 py-2.5 shadow-sm group hover:shadow-md transition-all">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/85">Avg / Zone</span>
                <div className="w-6 h-6 rounded-md bg-white/15 flex items-center justify-center">
                  <BarChart3 className="w-3.5 h-3.5 text-white" />
                </div>
              </div>
              <p className="text-lg sm:text-xl font-bold text-white leading-tight tabular-nums">{avgTicketsPerZone}</p>
              <p className="text-[10px] text-white/70 mt-0.5">tickets per zone</p>
            </div>
            
            {/* Zone Staff */}
            <div className="relative overflow-hidden bg-gradient-to-br from-[#82A094] to-[#4F6A64] rounded-xl px-3.5 py-2.5 shadow-sm group hover:shadow-md transition-all">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/85">Zone Staff</span>
                <div className="w-6 h-6 rounded-md bg-white/15 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5 text-white" />
                </div>
              </div>
              <p className="text-lg sm:text-xl font-bold text-white leading-tight tabular-nums">{totalZoneStaff}</p>
              <p className="text-[10px] text-white/70 mt-0.5">technicians</p>
            </div>
            
            {/* Coverage */}
            <div className="relative overflow-hidden bg-gradient-to-br from-[#CE9F6B] to-[#9E3B47] rounded-xl px-3.5 py-2.5 shadow-sm group hover:shadow-md transition-all">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/85">Coverage</span>
                <div className="w-6 h-6 rounded-md bg-white/15 flex items-center justify-center">
                  <Target className="w-3.5 h-3.5 text-white" />
                </div>
              </div>
              <p className="text-lg sm:text-xl font-bold text-white leading-tight tabular-nums">{staffedZones}/{zones.length}</p>
              <p className="text-[10px] text-white/70 mt-0.5">zones staffed</p>
            </div>
          </div>

          {/* Zone Cards Grid - Compact 4-column desktop layout */}
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <div className="p-1 bg-gradient-to-br from-[#6F8A9D] to-[#546A7A] rounded">
                <Building2 className="w-3.5 h-3.5 text-white" />
              </div>
              <h4 className="font-bold text-xs uppercase tracking-wider text-[#546A7A]">Zone Details</h4>
              <div className="h-px flex-1 bg-slate-200/80" />
              <Badge className="bg-[#96AEC2]/20 text-[#546A7A] border-0 text-[10px] px-2 py-0.5">
                {zones.length} zones
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {zones.map((zone, idx) => {
                const resolutionTime = getZoneResolutionTime(zone);
                const performance = getResolutionTimePerformance(resolutionTime);
                const gradientColor = zoneGradients[idx % zoneGradients.length];
                
                return (
                  <div 
                    key={zone.id} 
                    className="relative bg-white rounded-xl border border-[#92A2A5]/40 overflow-hidden hover:shadow-md transition-all duration-200 group"
                  >
                    {/* Gradient top border */}
                    <div className={`absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r ${gradientColor}`} />
                    
                    <div className="relative p-3.5">
                      {/* Zone Header */}
                      <div className="flex items-center justify-between mb-2.5 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`p-1.5 bg-gradient-to-br ${gradientColor} rounded-lg shadow-sm flex-shrink-0`}>
                            <MapPin className="w-3.5 h-3.5 text-white" />
                          </div>
                          <div className="min-w-0">
                            <h5 className="font-bold text-sm text-[#546A7A] truncate">{zone.name}</h5>
                            <p className="text-[10px] text-[#979796]">Zone #{zone.id}</p>
                          </div>
                        </div>
                        <Badge className={`text-[10px] px-1.5 py-0 flex-shrink-0 ${zone.totalTickets > 0 ? 'bg-[#96AEC2]/20 text-[#546A7A]' : 'bg-[#AEBFC3]/20 text-[#757777]'}`}>
                          {zone.totalTickets > 0 ? (
                            <><Zap className="w-2.5 h-2.5 mr-0.5" />Active</>
                          ) : 'Idle'}
                        </Badge>
                      </div>
                      
                      {/* Primary Stats Grid */}
                      <div className="grid grid-cols-2 gap-2 mb-2.5">
                        <div className="bg-slate-50 rounded-lg px-2.5 py-1.5 text-center border border-slate-100">
                          <p className="text-base font-bold text-[#546A7A] leading-tight tabular-nums">{zone.totalTickets}</p>
                          <p className="text-[10px] font-medium text-[#757777]">Tickets</p>
                        </div>
                        <div className="bg-slate-50 rounded-lg px-2.5 py-1.5 text-center border border-slate-100">
                          <p className="text-base font-bold text-[#546A7A] leading-tight tabular-nums">{formatResolutionTime(resolutionTime)}</p>
                          <p className="text-[10px] font-medium text-[#757777]">Avg Resolve</p>
                        </div>
                      </div>
                      
                      {/* Compact Details Grid - 2 slim rows instead of 5 stacked bars */}
                      <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                        <div className="bg-[#6F8A9D]/10 rounded-md px-2 py-1 text-center">
                          <p className="text-xs font-bold text-[#546A7A] tabular-nums">{zone.zoneManagerCount || 0}</p>
                          <p className="text-[9px] text-[#5D6E73] truncate">Managers</p>
                        </div>
                        <div className="bg-[#96AEC2]/10 rounded-md px-2 py-1 text-center">
                          <p className="text-xs font-bold text-[#546A7A] tabular-nums">{zone.zoneUserCount || 0}</p>
                          <p className="text-[9px] text-[#5D6E73] truncate">Users</p>
                        </div>
                        <div className="bg-[#82A094]/10 rounded-md px-2 py-1 text-center">
                          <p className="text-xs font-bold text-[#4F6A64] tabular-nums">{zone.servicePersonCount || 0}</p>
                          <p className="text-[9px] text-[#4F6A64] truncate">Techs</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 mb-2.5">
                        <div className="flex items-center justify-between bg-[#CE9F6B]/10 rounded-md px-2 py-1">
                          <span className="text-[10px] font-medium text-[#976E44] flex items-center gap-1">
                            <Building2 className="w-2.5 h-2.5" /> Customers
                          </span>
                          <span className="text-xs font-bold text-[#976E44] tabular-nums">{zone.customerCount || 0}</span>
                        </div>
                        <div className="flex items-center justify-between bg-sky-50 rounded-md px-2 py-1">
                          <span className="text-[10px] font-medium text-[#546A7A] flex items-center gap-1">
                            <Server className="w-2.5 h-2.5" /> Assets
                          </span>
                          <span className="text-xs font-bold text-[#546A7A] tabular-nums">{zone.assetCount || 0}</span>
                        </div>
                      </div>
                      
                      {/* Performance Bar */}
                      <div className="pt-2 border-t border-slate-100">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-medium text-[#757777]">Resolution Speed</span>
                          <Badge className={`text-[9px] font-semibold ${performance.bgClass} ${performance.textClass} border-0 px-1.5 py-0`}>
                            <div className={`w-1.5 h-1.5 rounded-full ${performance.dotColor} mr-1`} />
                            {performance.level}
                          </Badge>
                        </div>
                        <div className="relative h-1.5 bg-[#AEBFC3]/20 rounded-full overflow-hidden">
                          <div 
                            className={`absolute inset-y-0 left-0 bg-gradient-to-r ${performance.color} rounded-full transition-all duration-500`}
                            style={{ width: `${resolutionTime === 0 ? 0 : Math.max(15, 100 - Math.min(85, (resolutionTime / 72) * 100))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Top Performers Section - Compact */}
          {zones.length > 1 && sortedByResolution.length > 0 && (
            <div className="relative overflow-hidden bg-gradient-to-br from-[#82A094] via-[#4F6A64] to-[#546A7A] rounded-xl p-3.5 shadow-sm">
              <div className="relative">
                <h4 className="font-bold text-sm text-white mb-2.5 flex items-center gap-2">
                  <div className="p-1.5 bg-white/20 rounded-lg">
                    <Award className="w-4 h-4 text-white" />
                  </div>
                  Fastest Resolution Zones
                  <Badge className="bg-white/20 text-white border-0 text-[10px] px-2 py-0">
                    <Sparkles className="w-2.5 h-2.5 mr-1" />
                    Top Performers
                  </Badge>
                </h4>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {sortedByResolution.slice(0, 3).map((zone, i) => {
                    const resolutionHours = getZoneResolutionTime(zone);
                    const medals = ['🥇', '🥈', '🥉'];
                    const bgStyles = [
                      'bg-white/15 border-white/25',
                      'bg-white/10 border-white/20',
                      'bg-white/10 border-white/15'
                    ];
                    
                    return (
                      <div 
                        key={zone.id} 
                        className={`${bgStyles[i]} border backdrop-blur-sm rounded-lg px-3 py-2 flex items-center gap-2.5 hover:bg-white/20 transition-colors`}
                      >
                        <div className="text-xl">{medals[i]}</div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-sm text-white truncate">{zone.name}</p>
                          <div className="flex items-center gap-1 text-xs text-white/80">
                            <Timer className="w-3 h-3" />
                            <span className="font-semibold">
                              {formatResolutionTime(resolutionHours)}
                            </span>
                          </div>
                        </div>
                        {i === 0 && <Star className="w-4 h-4 text-[#CE9F6B]" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Live Indicator */}
          <div className="flex justify-center">
            <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full border border-slate-200">
              <div className="w-1.5 h-1.5 bg-[#82A094] rounded-full animate-pulse" />
              <span className="text-[11px] font-medium text-[#757777]">Live Data</span>
              <Activity className="w-3 h-3 text-[#979796]" />
            </div>
          </div>
        </CardContent>
      </Card>
  );
}
