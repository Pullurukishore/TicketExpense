import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { getNotesWithoutLocation, hasLocationData } from './LocationDisplay';
import { PhotoDisplay, getNotesWithoutPhotos, hasPhotoData } from './PhotoDisplay';
import api from '@/lib/api/axios';

interface TicketActivityProps {
  ticketId: number;
  fullWidth?: boolean;
  ticket?: {
    status?: string;
    updatedAt?: string | Date;
    zone?: {
      id: number;
      name: string;
    };
  };
}

interface ActivityItem {
  id: string;
  type: string;
  description: string;
  data: {
    status?: string;
    newStatus?: string;
    notes?: string;
    content?: string;
    details?: string;
    action?: string;
    fileName?: string;
    fileSize?: number;
    fileType?: string;
    reportId?: number;
    scheduledDate?: string;
    activityType?: string;
    servicePerson?: { name?: string };
    location?: string;
    latitude?: number | null;
    longitude?: number | null;
    accuracy?: number | null;
    locationSource?: string;
    [key: string]: any;
  };
  user?: {
    id: number;
    name: string | null;
    email?: string;
    role?: string;
  };
  createdAt: string | Date;
  updatedAt?: string | Date;
}

type CategoryFilter = 'ALL' | 'STATUS' | 'NOTES' | 'REPORTS' | 'SCHEDULE';

function CompactLocationStrip({
  notes,
  locationData,
}: {
  notes?: string;
  locationData?: {
    location?: string;
    latitude?: number | null;
    longitude?: number | null;
    accuracy?: number | null;
    locationSource?: string;
  };
}) {
  if (!notes && !locationData) return null;

  const locationMatch = notes?.match(/📍 Location:\s*([^\n]+)/);
  const coordsMatch = notes?.match(/📍 Coordinates:\s*([^\n]+)/);
  const sourceMatch = notes?.match(/📌 Source:\s*([^\n]+)/);

  const lat = locationData?.latitude != null ? Number(locationData.latitude) : NaN;
  const lng = locationData?.longitude != null ? Number(locationData.longitude) : NaN;
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const acc = locationData?.accuracy != null ? Number(locationData.accuracy) : NaN;
  const hasAccuracy = Number.isFinite(acc);

  const hasStructured = !!(locationData && (locationData.location || hasCoords));
  const computedSource =
    locationData?.locationSource === 'manual'
      ? 'Manual'
      : hasAccuracy
        ? acc <= 100
          ? `Accurate (${Math.round(acc)}m)`
          : `Low Accuracy (${Math.round(acc)}m)`
        : undefined;

  const location = locationData?.location || locationMatch?.[1]?.trim();
  const coordinates = hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : coordsMatch?.[1]?.trim();
  const rawSource = hasStructured ? computedSource : sourceMatch?.[1]?.replace(/^[✓⚠]\s*/, '').trim();
  const isAccurate = rawSource ? /accurate|manual/i.test(rawSource) : false;

  if (!location && !coordinates) return null;

  const handleOpenMap = () => {
    if (!coordinates) return;
    const [parsedLat, parsedLng] = coordinates.split(',').map((c) => parseFloat(c.trim()));
    if (!isNaN(parsedLat) && !isNaN(parsedLng)) {
      window.open(`https://www.google.com/maps?q=${parsedLat},${parsedLng}`, '_blank');
    }
  };

  return (
    <div className="rounded-lg border border-[#96AEC2]/50 bg-[#96AEC2]/10 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <MapPin className="h-3.5 w-3.5 text-[#546A7A] mt-0.5 shrink-0" />
          <div className="min-w-0">
            {location && <p className="text-[#546A7A] font-medium leading-snug break-words">{location}</p>}
            {coordinates && <span className="text-[11px] font-mono text-[#5D6E73]">{coordinates}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {rawSource && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium ${isAccurate ? 'bg-[#82A094]/20 text-[#4F6A64]' : 'bg-[#CE9F6B]/20 text-[#976E44]'
                }`}
            >
              {isAccurate ? <CheckCircle2 className="h-2.5 w-2.5" /> : <AlertCircle className="h-2.5 w-2.5" />}
              {rawSource}
            </span>
          )}
          {coordinates && (
            <button
              type="button"
              onClick={handleOpenMap}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#96AEC2]/50 text-[11px] font-semibold text-[#546A7A] hover:bg-[#546A7A] hover:text-white transition-colors"
            >
              Map
              <ExternalLink className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const ONSITE_VISIT_STATUSES = new Set([
  'ONSITE_VISIT_STARTED',
  'ONSITE_VISIT_REACHED',
  'ONSITE_VISIT_IN_PROGRESS',
  'ONSITE_VISIT_RESOLVED',
  'ONSITE_VISIT_COMPLETED',
  'ONSITE_VISIT_PENDING',
  'ONSITE_VISIT_PLANNED',
  'ONSITE_VISIT',
]);

function formatStatusName(status?: string): string {
  if (!status) return '';
  return status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

function getStatusBadgeClass(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'CLOSED' || s === 'RESOLVED' || s === 'ONSITE_VISIT_RESOLVED' || s === 'ONSITE_VISIT_COMPLETED') {
    return 'bg-[#82A094]/15 text-[#4F6A64] border-[#82A094]/40';
  }
  if (s === 'CANCELLED' || s === 'REJECTED') {
    return 'bg-[#E17F70]/15 text-[#9E3B2D] border-[#E17F70]/40';
  }
  if (s === 'IN_PROGRESS' || s === 'WAITING_FOR_CUSTOMER' || s.startsWith('PENDING') || s.startsWith('SPARE_PARTS')) {
    return 'bg-[#CE9F6B]/15 text-[#976E44] border-[#CE9F6B]/40';
  }
  if (s.startsWith('ONSITE_VISIT') || s === 'ASSIGNED') {
    return 'bg-[#6F8A9D]/15 text-[#546A7A] border-[#6F8A9D]/40';
  }
  return 'bg-[#96AEC2]/15 text-[#546A7A] border-[#96AEC2]/40';
}

function getOrderPriority(activity: ActivityItem): number {
  if (activity.type === 'TICKET_CREATED') return 0;
  const status = String(activity.data?.status || activity.data?.newStatus || '').toUpperCase();
  if (activity.type === 'STATUS_CHANGE' && status === 'OPEN') return 1;
  if (activity.type === 'STATUS_CHANGE') return 2;
  return 3;
}

function getStatusKey(activity: ActivityItem): string {
  const status = String(activity.data?.status || activity.data?.newStatus || '').toUpperCase();
  if (status) return status;
  const desc = String(activity.description || '').toLowerCase();
  if (desc.includes('assigned to')) return 'ASSIGNED';
  const match = desc.match(/changed status to\s+(.+)/i);
  return match ? match[1].trim().replace(/\s+/g, '_').toUpperCase() : '';
}

function isGenericStatusDesc(text: string): boolean {
  return /^(changed status to\s+|ticket assigned to service person$|ticket assigned$|ticket created$)/i.test(
    text.trim()
  );
}

function getActivityCategory(type: string): Exclude<CategoryFilter, 'ALL'> {
  if (type === 'STATUS_CHANGE' || type === 'TICKET_CREATED') return 'STATUS';
  if (type === 'NOTE' || type === 'NOTE_ADDED') return 'NOTES';
  if (type === 'REPORT_UPLOADED') return 'REPORTS';
  if (type === 'SCHEDULED') return 'SCHEDULE';
  return 'STATUS';
}

function extractCleanNote(activity: ActivityItem): string {
  const raw =
    activity.type === 'NOTE' || activity.type === 'NOTE_ADDED'
      ? activity.data?.content || activity.data?.notes || ''
      : activity.data?.notes || '';

  if (!raw || typeof raw !== 'string') return '';

  const cleaned = getNotesWithoutPhotos(getNotesWithoutLocation(raw))
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const normalizedNote = cleaned.toLowerCase();
  const normalizedDesc = String(activity.description || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const statusText = formatStatusName(activity.data?.status || activity.data?.newStatus).toLowerCase();

  if (
    normalizedNote === normalizedDesc ||
    normalizedNote === `changed status to ${statusText}` ||
    normalizedNote === `changed status to ${String(activity.data?.status || '').toLowerCase()}` ||
    normalizedNote === 'ticket assigned to service person' ||
    isGenericStatusDesc(cleaned)
  ) {
    return '';
  }

  return cleaned;
}

function formatActorRole(role?: string): string {
  if (!role) return '';
  return role
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export function TicketActivity({ ticketId, fullWidth = false, ticket }: TicketActivityProps) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [filter, setFilter] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchActivities = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const response = await api.get(`/tickets/${ticketId}/activity`);
        setActivities(Array.isArray(response.data) ? response.data : []);
      } catch {
        // Keep current list on transient fetch failure
      } finally {
        setLoading(false);
        if (isManual) setRefreshing(false);
      }
    },
    [ticketId]
  );

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities, ticket?.status, ticket?.updatedAt]);

  const { orderedNewestFirst, displayedActivities } = useMemo(() => {
    const ascending = [...activities].sort((a, b) => {
      const timeDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (timeDiff !== 0) return timeDiff;
      const prioDiff = getOrderPriority(a) - getOrderPriority(b);
      if (prioDiff !== 0) return prioDiff;
      return String(a.id).localeCompare(String(b.id));
    });

    const deduped: ActivityItem[] = [];
    for (const current of ascending) {
      const curTime = new Date(current.createdAt).getTime();
      const dupIdx = deduped.findIndex((existing) => {
        if (Math.abs(curTime - new Date(existing.createdAt).getTime()) > 10000) return false;
        if (current.type === 'STATUS_CHANGE' && existing.type === 'STATUS_CHANGE') {
          const curStatus = getStatusKey(current);
          const extStatus = getStatusKey(existing);
          if (curStatus && extStatus && curStatus === extStatus) return true;
        }
        return (
          current.type === existing.type &&
          String(current.description || '').trim().toLowerCase() ===
          String(existing.description || '').trim().toLowerCase()
        );
      });

      if (dupIdx === -1) {
        deduped.push(current);
      } else {
        const existing = deduped[dupIdx];
        const curGeneric = isGenericStatusDesc(current.description || '');
        const extGeneric = isGenericStatusDesc(existing.description || '');
        const curNote = extractCleanNote(current);
        const extNote = extractCleanNote(existing);
        if ((extGeneric && !curGeneric) || (curGeneric === extGeneric && curNote.length > extNote.length)) {
          deduped[dupIdx] = current;
        }
      }
    }

    const newestFirst = [...deduped].reverse();
    return {
      orderedNewestFirst: newestFirst,
      displayedActivities: sortOrder === 'desc' ? newestFirst : deduped,
    };
  }, [activities, sortOrder]);

  const categoryCounts = useMemo(() => {
    const counts = { ALL: orderedNewestFirst.length, STATUS: 0, NOTES: 0, REPORTS: 0, SCHEDULE: 0 };
    for (const item of orderedNewestFirst) {
      counts[getActivityCategory(item.type)]++;
    }
    return counts;
  }, [orderedNewestFirst]);

  const visibleActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return displayedActivities.filter((item) => {
      if (filter !== 'ALL' && getActivityCategory(item.type) !== filter) return false;
      if (!q) return true;

      const haystack = [
        item.description,
        item.data?.status,
        item.data?.fileName,
        item.data?.activityType,
        item.data?.servicePerson?.name,
        item.user?.name,
        item.user?.email,
        extractCleanNote(item),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [displayedActivities, filter, searchQuery]);

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="animate-spin rounded-full h-7 w-7 border-t-2 border-b-2 border-[#6F8A9D]" />
      </div>
    );
  }

  if (orderedNewestFirst.length === 0) {
    return (
      <div className="text-center py-10 text-sm text-[#757777]">
        No activity recorded for this ticket yet.
      </div>
    );
  }

  const latestActivity = orderedNewestFirst[0];
  const latestDate = latestActivity ? new Date(latestActivity.createdAt) : null;
  const latestActor = latestActivity?.user?.name || latestActivity?.user?.email?.split('@')[0] || 'System';

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'TICKET_CREATED':
        return <Plus className="h-3.5 w-3.5 text-white" />;
      case 'STATUS_CHANGE':
        return <Activity className="h-3.5 w-3.5 text-white" />;
      case 'NOTE':
      case 'NOTE_ADDED':
        return <MessageSquare className="h-3.5 w-3.5 text-white" />;
      case 'REPORT_UPLOADED':
        return <FileText className="h-3.5 w-3.5 text-white" />;
      case 'SCHEDULED':
        return <Calendar className="h-3.5 w-3.5 text-white" />;
      default:
        return <Clock className="h-3.5 w-3.5 text-white" />;
    }
  };

  const getActivityColor = (type: string) => {
    switch (type) {
      case 'TICKET_CREATED':
        return 'bg-[#82A094]';
      case 'STATUS_CHANGE':
        return 'bg-[#6F8A9D]';
      case 'NOTE':
      case 'NOTE_ADDED':
        return 'bg-[#4F6A64]';
      case 'REPORT_UPLOADED':
        return 'bg-[#E17F70]';
      case 'SCHEDULED':
        return 'bg-[#CE9F6B]';
      default:
        return 'bg-[#757777]';
    }
  };

  const filterTabs: { key: CategoryFilter; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: categoryCounts.ALL },
    { key: 'STATUS', label: 'Status', count: categoryCounts.STATUS },
    { key: 'NOTES', label: 'Notes', count: categoryCounts.NOTES },
    { key: 'REPORTS', label: 'Reports', count: categoryCounts.REPORTS },
    { key: 'SCHEDULE', label: 'Schedule', count: categoryCounts.SCHEDULE },
  ];

  return (
    <div className="space-y-4">
      {/* Full-Width Summary Strip */}
      {fullWidth && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#757777]">Total Events</p>
            <p className="text-lg font-bold text-[#546A7A] mt-0.5">{categoryCounts.ALL}</p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#757777]">Status Transitions</p>
            <p className="text-lg font-bold text-[#546A7A] mt-0.5">{categoryCounts.STATUS}</p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#757777]">Notes, Reports & Schedules</p>
            <p className="text-lg font-bold text-[#546A7A] mt-0.5">
              {categoryCounts.NOTES + categoryCounts.REPORTS + categoryCounts.SCHEDULE}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#757777]">Latest Activity</p>
            <p className="text-sm font-semibold text-[#546A7A] truncate mt-0.5">
              {latestDate && !Number.isNaN(latestDate.getTime())
                ? formatDistanceToNow(latestDate, { addSuffix: true })
                : 'Just now'}
            </p>
            <p className="text-[11px] text-[#757777] truncate">by {latestActor}</p>
          </div>
        </div>
      )}

      {/* Toolbar: Category Filter + Search + Sort & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterTabs
            .filter((tab) => tab.key === 'ALL' || tab.count > 0)
            .map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${active
                    ? 'bg-[#546A7A] text-white shadow-xs'
                    : 'bg-slate-100 text-[#5D6E73] hover:bg-slate-200/70'
                    }`}
                >
                  <span>{tab.label}</span>
                  <span className={`text-[10px] ${active ? 'text-white/80' : 'text-[#757777]'}`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {fullWidth && (
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#979796] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by user, status, note..."
                className="h-8 w-52 sm:w-64 pl-8 pr-7 text-xs rounded-lg border border-slate-200 bg-white text-[#546A7A] placeholder:text-[#979796] focus:outline-none focus:ring-2 focus:ring-[#6F8A9D]/30 focus:border-[#6F8A9D]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#979796] hover:text-[#546A7A]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium bg-slate-100 text-[#546A7A] hover:bg-slate-200/70 transition-colors"
            title="Toggle chronological order"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
          </button>

          <button
            type="button"
            onClick={() => fetchActivities(true)}
            disabled={refreshing}
            className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-slate-100 text-[#546A7A] hover:bg-slate-200/70 transition-colors disabled:opacity-50"
            title="Refresh timeline"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Timeline List */}
      {visibleActivities.length === 0 ? (
        <div className="text-center py-8 text-xs text-[#757777]">
          No matching timeline activities found.
        </div>
      ) : (
        <div className={`${fullWidth ? 'max-h-[680px]' : 'max-h-[520px]'} overflow-y-auto pr-1.5`}>
          <ul className="space-y-3">
            {visibleActivities.map((activity, index) => {
              const statusVal = activity.data?.status || activity.data?.newStatus || '';
              const cleanNote = extractCleanNote(activity);
              const isOnsite =
                activity.type === 'STATUS_CHANGE' && !!statusVal && ONSITE_VISIT_STATUSES.has(statusVal);
              const showLocation =
                isOnsite &&
                (!!activity.data?.location ||
                  (activity.data?.latitude != null && activity.data?.longitude != null) ||
                  hasLocationData(activity.data?.notes));
              const showPhoto = hasPhotoData(activity.data?.notes);
              const actorName = activity.user?.name || activity.user?.email?.split('@')[0] || 'System';
              const actorRole = formatActorRole(activity.user?.role);
              const isGenericStatus =
                activity.type === 'STATUS_CHANGE' &&
                /^changed status to\s+/i.test(String(activity.description || '').trim());
              const dateObj = new Date(activity.createdAt);
              const isValidDate = !Number.isNaN(dateObj.getTime());

              return (
                <li key={activity.id} className="relative pl-10">
                  {index !== visibleActivities.length - 1 && (
                    <span
                      className="absolute left-[13px] top-8 bottom-[-12px] w-px bg-slate-200"
                      aria-hidden="true"
                    />
                  )}

                  <span
                    className={`absolute left-0 top-1.5 h-7 w-7 rounded-lg ${getActivityColor(activity.type)} flex items-center justify-center ring-2 ring-white shadow-xs`}
                  >
                    {getActivityIcon(activity.type)}
                  </span>

                  <div className="rounded-xl border border-slate-200/85 bg-white hover:border-[#96AEC2] hover:shadow-xs px-4 py-3 transition-all">
                    <div
                      className={`flex flex-col ${fullWidth ? 'md:flex-row md:items-start md:justify-between gap-3' : 'gap-2'
                        }`}
                    >
                      {/* Main Event Content */}
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {activity.type === 'STATUS_CHANGE' ? (
                            <>
                              {statusVal && (
                                <Badge
                                  variant="outline"
                                  className={`text-[11px] font-semibold px-2.5 py-0.5 ${getStatusBadgeClass(statusVal)}`}
                                >
                                  {formatStatusName(statusVal)}
                                </Badge>
                              )}
                              <span className="text-xs font-semibold text-[#546A7A]">
                                {isGenericStatus ? 'Status updated' : activity.description}
                              </span>
                            </>
                          ) : activity.type === 'TICKET_CREATED' ? (
                            <Badge
                              variant="outline"
                              className="text-[11px] font-semibold px-2.5 py-0.5 bg-[#82A094]/15 text-[#4F6A64] border-[#82A094]/40"
                            >
                              Ticket Created
                            </Badge>
                          ) : activity.type === 'REPORT_UPLOADED' ? (
                            <>
                              <Badge
                                variant="outline"
                                className="text-[11px] font-semibold px-2.5 py-0.5 bg-[#E17F70]/15 text-[#9E3B2D] border-[#E17F70]/40"
                              >
                                Service Report
                              </Badge>
                              <span className="text-xs font-semibold text-[#546A7A]">Uploaded service report</span>
                            </>
                          ) : activity.type === 'SCHEDULED' ? (
                            <>
                              <Badge
                                variant="outline"
                                className="text-[11px] font-semibold px-2.5 py-0.5 bg-[#CE9F6B]/15 text-[#976E44] border-[#CE9F6B]/40"
                              >
                                Scheduled
                              </Badge>
                              <span className="text-xs font-semibold text-[#546A7A]">{activity.description}</span>
                            </>
                          ) : activity.type === 'NOTE' || activity.type === 'NOTE_ADDED' ? (
                            <>
                              <Badge
                                variant="outline"
                                className="text-[11px] font-semibold px-2.5 py-0.5 bg-[#4F6A64]/10 text-[#4F6A64] border-[#82A094]/40"
                              >
                                Note
                              </Badge>
                              {!cleanNote && activity.description && (
                                <span className="text-xs font-medium text-[#546A7A]">{activity.description}</span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-[#546A7A]">{activity.description}</span>
                          )}

                          {/* Actor Inline Chip */}
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#757777] md:ml-1">
                            <span className="text-slate-300 hidden sm:inline">•</span>
                            <User className="h-3 w-3 text-[#979796]" />
                            <span className="font-medium text-[#5D6E73]">{actorName}</span>
                            {actorRole && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#5D6E73] text-[10px] font-medium">
                                {actorRole}
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Clean Note */}
                        {cleanNote && (
                          <p className="text-xs text-[#546A7A] bg-slate-50/90 border border-slate-200/70 rounded-lg px-3 py-2 leading-relaxed">
                            {cleanNote}
                          </p>
                        )}

                        {/* Report Attachment */}
                        {activity.type === 'REPORT_UPLOADED' && activity.data?.fileName && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#6F8A9D]/10 border border-[#6F8A9D]/30 rounded-lg">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-4 w-4 text-[#546A7A] shrink-0" />
                              <span className="text-xs font-medium text-[#546A7A] truncate">
                                {activity.data.fileName}
                              </span>
                              {activity.data.fileSize && (
                                <span className="text-[11px] text-[#757777] shrink-0">
                                  ({(activity.data.fileSize / 1024).toFixed(1)} KB)
                                </span>
                              )}
                            </div>
                            {activity.data.reportId && (
                              <a
                                href={`/api/tickets/${ticketId}/reports/${activity.data.reportId}/download`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#6F8A9D]/40 text-[11px] font-semibold text-[#546A7A] hover:bg-[#546A7A] hover:text-white transition-colors shrink-0"
                              >
                                <Download className="h-3 w-3" />
                                Download
                              </a>
                            )}
                          </div>
                        )}

                        {/* Scheduled Activity Details */}
                        {activity.type === 'SCHEDULED' && (
                          <div className="rounded-lg border border-[#CE9F6B]/40 bg-[#CE9F6B]/10 px-3 py-2 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                              {activity.data?.scheduledDate && (
                                <span className="inline-flex items-center gap-1.5 font-medium text-[#546A7A]">
                                  <Calendar className="h-3.5 w-3.5 text-[#976E44] shrink-0" />
                                  {format(new Date(activity.data.scheduledDate), 'MMM d, yyyy')}
                                </span>
                              )}
                              {activity.data?.activityType && (
                                <span className="text-[#5D6E73] font-medium truncate">
                                  {activity.data.activityType.replace(/_/g, ' ')}
                                </span>
                              )}
                              <div className="flex items-center justify-between sm:justify-end gap-2">
                                {activity.data?.servicePerson?.name && (
                                  <span className="inline-flex items-center gap-1 text-[#5D6E73] truncate">
                                    <UserCheck className="h-3.5 w-3.5 text-[#976E44] shrink-0" />
                                    {activity.data.servicePerson.name}
                                  </span>
                                )}
                                {activity.data?.status && (
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] px-2 py-0 shrink-0 ${getStatusBadgeClass(activity.data.status)}`}
                                  >
                                    {formatStatusName(activity.data.status)}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Compact Onsite Location */}
                        {showLocation && (
                          <CompactLocationStrip
                            notes={activity.data?.notes}
                            locationData={{
                              location: activity.data?.location,
                              latitude: activity.data?.latitude,
                              longitude: activity.data?.longitude,
                              accuracy: activity.data?.accuracy,
                              locationSource: activity.data?.locationSource,
                            }}
                          />
                        )}

                        {/* Photos */}
                        {showPhoto && (
                          <PhotoDisplay
                            notes={activity.data?.notes}
                            activityId={activity.id}
                            ticketId={ticketId}
                          />
                        )}
                      </div>

                      {/* Timestamp Column */}
                      {isValidDate && (
                        <div
                          title={format(dateObj, 'PPpp')}
                          className={`flex shrink-0 ${fullWidth
                            ? 'md:flex-col md:items-end md:text-right md:min-w-[145px] md:border-l md:border-slate-100 md:pl-4 items-center justify-between gap-2 pt-1 md:pt-0 border-t border-slate-100 md:border-t-0'
                            : 'items-center justify-between gap-2 pt-1 border-t border-slate-100'
                            }`}
                        >
                          <time dateTime={dateObj.toISOString()} className="text-xs font-semibold text-[#546A7A]">
                            {format(dateObj, 'h:mm a')}
                          </time>
                          <span className="text-[11px] text-[#757777]">{format(dateObj, 'MMM d, yyyy')}</span>
                          {fullWidth && (
                            <span className="text-[10px] text-[#979796]">
                              {formatDistanceToNow(dateObj, { addSuffix: true })}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
