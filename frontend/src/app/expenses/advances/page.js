'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconPlus,
  IconFileText,
  IconSearch,
  IconClock,
  IconCheckCircle,
  IconMapPin,
  IconCalendar,
  IconArrowRight,
  IconRupee,
  IconRefreshCw,
  IconDownload,
  IconX,
  IconBuilding,
  IconAdvances,
  IconTrash,
  IconUsers,
  IconWallet,
} from '@/components/icons';

const STATUS_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active in Hand' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'PAID', label: 'Paid' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'SETTLED', label: 'Settled' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'REJECTED', label: 'Rejected' },
];

export default function AdvancesPage() {
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [deleteModal, setDeleteModal] = useState(null);
  const [actionLoading, setActionLoading] = useState(null);

  const router = useRouter();
  const { user } = useAuth();

  const isServicePerson = user?.role === 'SERVICE_PERSON';
  const isApproverRole = user?.role === 'ADMIN' || user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER';

  const statusFilters = useMemo(() => {
    if (isApproverRole) {
      return [
        { key: 'ALL', label: 'All' },
        { key: 'ACTIVE', label: 'Active in Hand' },
        { key: 'PENDING', label: 'Pending' },
        { key: 'PAID', label: 'Paid' },
        { key: 'APPROVED', label: 'Approved' },
        { key: 'SETTLED', label: 'Settled' },
        { key: 'REJECTED', label: 'Rejected' },
      ];
    }
    return [
      { key: 'ALL', label: 'All' },
      { key: 'ACTIVE', label: 'Active in Hand' },
      { key: 'PENDING', label: 'Pending' },
      { key: 'PAID', label: 'Paid' },
      { key: 'APPROVED', label: 'Approved' },
      { key: 'SETTLED', label: 'Settled' },
      { key: 'DRAFT', label: 'Draft' },
      { key: 'REJECTED', label: 'Rejected' },
    ];
  }, [isApproverRole]);

  useEffect(() => {
    fetchAdvances();
  }, [isApproverRole]);

  const fetchAdvances = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const scope = isApproverRole ? '&all=true' : '';
      const res = await api.get(`/advances?limit=100${scope}`);
      setAdvances(res.data.advances || []);
    } catch (err) {
      console.error('Failed to load advances:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleDelete = async (id) => {
    setActionLoading(id);
    try {
      await api.delete(`/advances/${id}`);
      setDeleteModal(null);
      fetchAdvances();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete advance request.');
    } finally {
      setActionLoading(null);
    }
  };

  // FinTech KPI Overview calculations
  const stats = useMemo(() => {
    const list = isApproverRole ? advances.filter((a) => a.status !== 'DRAFT') : advances;
    const totalCount = list.length;
    let totalAmt = 0;
    let activeCount = 0;
    let activeAmt = 0;
    let pendingCount = 0;
    let pendingAmt = 0;
    let approvedCount = 0;
    let approvedAmt = 0;
    let settledCount = 0;
    let settledAmt = 0;
    let draftCount = 0;
    let rejectedCount = 0;

    list.forEach((a) => {
      const amt = parseFloat(a.amount) || 0;
      totalAmt += amt;

      if (a.status === 'PENDING') {
        pendingCount++;
        pendingAmt += amt;
      } else if (a.status === 'APPROVED' || a.status === 'PAID') {
        activeCount++;
        activeAmt += amt;
        approvedCount++;
        approvedAmt += amt;
      } else if (a.status === 'SETTLED') {
        settledCount++;
        settledAmt += amt;
        approvedCount++;
        approvedAmt += amt;
      } else if (a.status === 'DRAFT') {
        draftCount++;
      } else if (a.status === 'REJECTED') {
        rejectedCount++;
      }
    });

    return {
      totalCount,
      totalAmt,
      activeCount,
      activeAmt,
      pendingCount,
      pendingAmt,
      approvedCount,
      approvedAmt,
      settledCount,
      settledAmt,
      draftCount,
      rejectedCount,
    };
  }, [advances, isApproverRole]);

  // Filter, Search & Sort
  const filtered = useMemo(() => {
    let list = advances.filter((a) => {
      // Drafts are strictly private to service persons, never shown to Admin/Lead
      if (isApproverRole && a.status === 'DRAFT') {
        return false;
      }

      // Status filter
      if (filter === 'ACTIVE') {
        if (a.status !== 'APPROVED' && a.status !== 'PAID') return false;
      } else if (filter !== 'ALL' && a.status !== filter) {
        return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const advNo = (a.advanceNumber || '').toLowerCase();
        const purpose = (a.purpose || '').toLowerCase();
        const location = (a.location || '').toLowerCase();
        const customer = (a.customer || '').toLowerCase();
        const ticketNo = (a.ticketNo || '').toLowerCase();
        const submitterName = (a.requester?.name || '').toLowerCase();
        const submitterCode = (a.requester?.employeeCode || '').toLowerCase();
        const settledClaimNo = (a.settledClaim?.claimNumber || '').toLowerCase();
        const amtStr = String(a.amount || '');

        return (
          advNo.includes(q) ||
          purpose.includes(q) ||
          location.includes(q) ||
          customer.includes(q) ||
          ticketNo.includes(q) ||
          submitterName.includes(q) ||
          submitterCode.includes(q) ||
          settledClaimNo.includes(q) ||
          amtStr.includes(q)
        );
      }

      return true;
    });

    // Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.requestedDate || b.createdAt) - new Date(a.requestedDate || a.createdAt);
      }
      if (sortBy === 'oldest') {
        return new Date(a.requestedDate || a.createdAt) - new Date(b.requestedDate || b.createdAt);
      }
      if (sortBy === 'highest') {
        return (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0);
      }
      if (sortBy === 'lowest') {
        return (parseFloat(a.amount) || 0) - (parseFloat(b.amount) || 0);
      }
      return 0;
    });

    return list;
  }, [advances, filter, searchQuery, sortBy]);

  // Export filtered advances to CSV directly in browser
  const handleExportCSV = () => {
    if (!filtered.length) return;

    const headers = [
      'Advance Number',
      'Requested Date',
      'Purpose',
      'Customer',
      'Location',
      'Ticket No',
      'Status',
      'Amount (INR)',
      'Settled Against Claim',
      'Requester',
    ];
    const rows = filtered.map((a) => [
      a.advanceNumber || '',
      new Date(a.requestedDate || a.createdAt).toLocaleDateString('en-IN'),
      `"${(a.purpose || '').replace(/"/g, '""')}"`,
      `"${(a.customer || '').replace(/"/g, '""')}"`,
      `"${(a.location || '').replace(/"/g, '""')}"`,
      `"${(a.ticketNo || '').replace(/"/g, '""')}"`,
      a.status || '',
      (parseFloat(a.amount) || 0).toFixed(2),
      a.settledClaim ? a.settledClaim.claimNumber : 'Unsettled',
      `"${(a.requester?.name || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `raydoo_advances_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const hasActiveFilters = filter !== 'ALL' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setFilter('ALL');
    setSearchQuery('');
  };

  // Zero-CLS Skeleton Loading Layout
  if (loading) {
    return (
      <div className={styles.fullWidthContainer}>
        {/* Header Skeleton */}
        <div className={styles.skeletonHeader}>
          <div>
            <div className={`${styles.skeletonPulse} ${styles.skTitle}`} />
            <div className={`${styles.skeletonPulse} ${styles.skSub}`} />
          </div>
          <div className={`${styles.skeletonPulse} ${styles.skBtn}`} />
        </div>

        {/* 4 Stat Cards Skeleton */}
        <div className={styles.statsGrid}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={`${styles.statCardSkeleton} ${styles.skeletonPulse}`}>
              <div className={styles.skStatTop} />
              <div className={styles.skStatNum} />
              <div className={styles.skStatFoot} />
            </div>
          ))}
        </div>

        {/* Controls Skeleton */}
        <div className={`${styles.controlsSkeleton} ${styles.skeletonPulse}`} />

        {/* Table Skeleton */}
        <div className={styles.tableSkeletonWrapper}>
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className={`${styles.tableRowSkeleton} ${styles.skeletonPulse}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.fullWidthContainer}>
      {/* --- Executive Page Header --- */}
      <div className={styles.pageHeader}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.titleRow}>
            <h1 className={styles.headerTitle}>
              {isServicePerson ? 'My Advances' : 'Cash Advances'}
            </h1>
            <span className={styles.totalBadge}>
              {advances.length} {advances.length === 1 ? 'Request' : 'Requests'}
            </span>
          </div>
          <p className={styles.headerSub}>
            {isServicePerson
              ? 'Request and track cash advances for upcoming site visits, customer visits, and site operations'
              : 'Audit, review, and track field cash advance disbursements and claim settlements'}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            className={`${styles.refreshBtn} ${refreshing ? styles.refreshSpinning : ''}`}
            onClick={() => fetchAdvances(true)}
            title="Refresh advances"
            aria-label="Refresh advances"
            disabled={refreshing}
          >
            <IconRefreshCw size={15} />
          </button>

          {advances.length > 0 && (
            <button
              className={styles.exportBtn}
              onClick={handleExportCSV}
              title="Export filtered records to CSV"
            >
              <IconDownload size={15} /> Export CSV
            </button>
          )}

          {isApproverRole && stats.pendingCount > 0 && (
            <button
              className={styles.exportBtn}
              style={{ borderColor: 'rgba(217, 119, 6, 0.4)', color: '#b45309', background: '#fffbeb' }}
              onClick={() => router.push('/expenses/approvals')}
            >
              <IconClock size={14} /> Review Approvals ({stats.pendingCount})
            </button>
          )}

          {isServicePerson && (
            <button
              className={styles.newAdvanceBtn}
              onClick={() => router.push('/expenses/advances/new')}
            >
              <IconPlus size={16} /> Request Cash Advance
            </button>
          )}
        </div>
      </div>

      {/* --- Premium Dashboard-Style KPI Cards (Click-to-Filter) --- */}
      <div className={styles.statsGrid}>
        {/* Card 1: Total Advances */}
        <div
          className={`${styles.statCard} ${styles.cardBlue} ${filter === 'ALL' ? styles.statCardActive : ''}`}
          onClick={() => setFilter('ALL')}
          role="button"
          tabIndex={0}
          title="Click to view all advances"
          onKeyDown={(e) => e.key === 'Enter' && setFilter('ALL')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Total Requests</span>
            <div className={styles.microIconBadge}>
              <IconAdvances size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>{stats.totalCount}</div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              ₹{stats.totalAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} total requested
            </span>
          </div>
        </div>

        {/* Card 2: Active Cash in Hand */}
        <div
          className={`${styles.statCard} ${styles.cardTeal} ${filter === 'ACTIVE' ? styles.statCardActive : ''}`}
          onClick={() => setFilter(filter === 'ACTIVE' ? 'ALL' : 'ACTIVE')}
          role="button"
          tabIndex={0}
          title="Click to filter by active cash in hand"
          onKeyDown={(e) => e.key === 'Enter' && setFilter(filter === 'ACTIVE' ? 'ALL' : 'ACTIVE')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Active in Hand</span>
            <div className={styles.microIconBadge}>
              <IconWallet size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            ₹{stats.activeAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.pillBadge}>
              {stats.activeCount > 0 ? `${stats.activeCount} disbursed & ready` : '✓ No active holding'}
            </span>
          </div>
        </div>

        {/* Card 3: Pending Approval */}
        <div
          className={`${styles.statCard} ${styles.cardAmber} ${filter === 'PENDING' ? styles.statCardActive : ''}`}
          onClick={() => setFilter(filter === 'PENDING' ? 'ALL' : 'PENDING')}
          role="button"
          tabIndex={0}
          title="Click to filter by pending advances"
          onKeyDown={(e) => e.key === 'Enter' && setFilter(filter === 'PENDING' ? 'ALL' : 'PENDING')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Pending Approval</span>
            <div className={styles.microIconBadge}>
              <IconClock size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>{stats.pendingCount}</div>
          <div className={styles.statFooter}>
            <span className={styles.pillBadge}>
              {stats.pendingCount > 0
                ? `● ₹${stats.pendingAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} awaiting`
                : '✓ All up to date'}
            </span>
          </div>
        </div>

        {/* Card 4: Settled Against Claims */}
        <div
          className={`${styles.statCard} ${styles.cardGreen} ${filter === 'SETTLED' ? styles.statCardActive : ''}`}
          onClick={() => setFilter(filter === 'SETTLED' ? 'ALL' : 'SETTLED')}
          role="button"
          tabIndex={0}
          title="Click to filter by settled advances"
          onKeyDown={(e) => e.key === 'Enter' && setFilter(filter === 'SETTLED' ? 'ALL' : 'SETTLED')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Settled in Claims</span>
            <div className={styles.microIconBadge}>
              <IconCheckCircle size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            ₹{stats.settledAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              <span className={styles.checkMark}>✓</span> {stats.settledCount} advances reconciled
            </span>
          </div>
        </div>
      </div>

      {/* --- Search & Multi-Dimensional Controls Card --- */}
      <div className={styles.controlsCard}>
        <div className={styles.controlsTopRow}>
          {/* Search Input with quick clear */}
          <div className={styles.searchWrapper}>
            <IconSearch size={15} className={styles.searchIcon} />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search by advance #, purpose, customer, site location, ticket #, submitter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                className={styles.clearSearchBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <IconX size={13} />
              </button>
            )}
          </div>

          {/* Sort By Dropdown */}
          <div className={styles.sortWrapper}>
            <span className={styles.sortLabel}>Sort by:</span>
            <select
              className={styles.sortSelect}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest Date</option>
              <option value="oldest">Oldest Date</option>
              <option value="highest">Highest Amount</option>
              <option value="lowest">Lowest Amount</option>
            </select>
          </div>
        </div>

        {/* Status Filter Tabs & Reset Row */}
        <div className={styles.filterRowsWrapper}>
          <div className={styles.filterBar}>
            {statusFilters.map((f) => {
              let count = 0;
              if (f.key === 'ALL') count = stats.totalCount;
              else if (f.key === 'ACTIVE') count = stats.activeCount;
              else if (f.key === 'PENDING') count = stats.pendingCount;
              else if (f.key === 'APPROVED') count = stats.approvedCount - stats.settledCount;
              else if (f.key === 'PAID') count = advances.filter((a) => a.status === 'PAID').length;
              else if (f.key === 'SETTLED') count = stats.settledCount;
              else if (f.key === 'DRAFT') count = stats.draftCount;
              else if (f.key === 'REJECTED') count = stats.rejectedCount;

              return (
                <button
                  key={f.key}
                  className={`${styles.filterBtn} ${filter === f.key ? styles.filterActive : ''}`}
                  onClick={() => setFilter(f.key)}
                >
                  <span>{f.label}</span>
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button className={styles.resetFiltersBtn} onClick={resetFilters}>
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* --- CONTENT AREA: Desktop Table, Mobile Cards, or Empty State --- */}
      {filtered.length === 0 ? (
        <div className={styles.emptyStateBox}>
          <div className={styles.emptyIconCircle}>
            <IconAdvances size={28} />
          </div>
          <div className={styles.emptyStateTitle}>
            {hasActiveFilters ? 'No matching advance requests found' : 'No advance requests recorded yet'}
          </div>
          <div className={styles.emptyStateSub}>
            {hasActiveFilters
              ? 'Try refining your search terms or clearing status filters to find the advance you need.'
              : isServicePerson
              ? 'Need upfront cash advance for your upcoming site visit or travel? Request an advance anytime.'
              : 'Advance requests submitted by team members will appear here for review.'}
          </div>
          <div className={styles.emptyActionsRow}>
            {hasActiveFilters ? (
              <button className={styles.clearFiltersBtn} onClick={resetFilters}>
                Clear Active Filters
              </button>
            ) : isServicePerson ? (
              <button
                className={styles.newAdvanceBtn}
                onClick={() => router.push('/expenses/advances/new')}
              >
                <IconPlus size={15} /> Request Cash Advance
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* ================= DESKTOP TABLE VIEW ================= */}
          <div className={styles.desktopTableWrapper}>
            <table className={styles.advancesTable}>
              <thead>
                <tr>
                  <th style={{ width: '150px' }}>ADVANCE #</th>
                  <th style={{ width: '130px' }}>REQUEST DATE</th>
                  <th>PURPOSE & SITE ALLOCATION</th>
                  {isApproverRole && <th style={{ width: '180px' }}>REQUESTER</th>}
                  <th style={{ width: '160px' }}>STATUS & SETTLEMENT</th>
                  <th style={{ width: '130px', textAlign: 'right' }}>AMOUNT</th>
                  <th style={{ width: '110px', textAlign: 'right' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((adv) => {
                  const isOwner = adv.requestedBy === user?.id;
                  const isDraft = adv.status === 'DRAFT';
                  const isSettled = adv.status === 'SETTLED' || !!adv.settledClaim;
                  const isActiveInHand = adv.status === 'APPROVED' || adv.status === 'PAID';

                  return (
                    <tr
                      key={adv.id}
                      className={styles.tableRowClickable}
                      onClick={() => router.push(`/advances/${adv.id}`)}
                    >
                      {/* Advance # */}
                      <td>
                        <span className={styles.advanceNumberCell}>
                          {adv.advanceNumber}
                        </span>
                      </td>

                      {/* Date */}
                      <td>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>
                          {new Date(adv.requestedDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className={styles.dateSubtext}>
                          Created {new Date(adv.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </div>
                      </td>

                      {/* Purpose & Site Allocation */}
                      <td>
                        <div className={styles.purposeCellGroup}>
                          <span className={styles.purposeText} title={adv.purpose}>
                            {adv.purpose || 'Site Cash Advance Request'}
                          </span>
                          {(adv.customer || adv.location || adv.ticketNo) && (
                            <div className={styles.siteSubtext}>
                              {adv.customer && (
                                <span className={styles.customerTag}>{adv.customer}</span>
                              )}
                              {adv.location && (
                                <span className={styles.locationText}>
                                  <IconMapPin size={11} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 2 }} />
                                  {adv.location}
                                </span>
                              )}
                              {adv.ticketNo && (
                                <span>#{adv.ticketNo}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Requester (For Lead / Admin) */}
                      {isApproverRole && (
                        <td>
                          <div className={styles.userCellGroup}>
                            <div className={styles.userAvatar}>
                              {adv.requester?.name?.charAt(0)?.toUpperCase() || 'U'}
                            </div>
                            <div>
                              <div className={styles.userName}>{adv.requester?.name || 'Unknown'}</div>
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Status & Settlement */}
                      <td>
                        <div className={styles.settlementCellGroup}>
                          <span
                            className={`${styles.statusPill} ${
                              adv.status === 'APPROVED' ? styles.statusApproved :
                              adv.status === 'PAID' ? styles.statusPaid :
                              adv.status === 'SETTLED' ? styles.statusSettled :
                              adv.status === 'PENDING' ? styles.statusPending :
                              adv.status === 'REJECTED' ? styles.statusRejected : styles.statusDraft
                            }`}
                          >
                            <span className={styles.statusDot}></span>
                            {adv.status}
                          </span>

                          {isSettled && adv.settledClaim && (
                            <div
                              className={styles.settledLinkBadge}
                              onClick={(e) => {
                                e.stopPropagation();
                                router.push(`/expenses/${adv.settledClaim.id}`);
                              }}
                              title="Click to view settled expense claim"
                            >
                              <span>Settled vs #{adv.settledClaim.claimNumber}</span>
                              <IconArrowRight size={10} />
                            </div>
                          )}

                          {isActiveInHand && (
                            <span className={styles.activeInHandBadge}>
                              <span>● In Hand</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Amount */}
                      <td className={styles.tableAmountCell}>
                        ₹{parseFloat(adv.amount || 0).toLocaleString('en-IN', {
                          maximumFractionDigits: 2,
                        })}
                      </td>

                      {/* Actions */}
                      <td>
                        <div
                          className={styles.tableActionsGroup}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            className={styles.viewDetailsBtn}
                            onClick={() => router.push(`/advances/${adv.id}`)}
                            title="View advance details"
                          >
                            <span>View</span>
                            <IconArrowRight size={12} />
                          </button>

                          {isDraft && isOwner && (
                            <button
                              className={styles.deleteRowBtn}
                              onClick={() => setDeleteModal(adv.id)}
                              title="Delete draft"
                            >
                              <IconTrash size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Table Footer Summary */}
            <div className={styles.tableFooter}>
              <span className={styles.tableCountSummary}>
                Showing <strong>{filtered.length}</strong> of <strong>{advances.length}</strong> advance requests
              </span>
              <span className={styles.tableTotalSum}>
                Total Value: <strong>
                  ₹{filtered.reduce((s, a) => s + (parseFloat(a.amount) || 0), 0).toLocaleString('en-IN', {
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </span>
            </div>
          </div>

          {/* ================= MOBILE CARDS LIST ================= */}
          <div className={styles.mobileListWrapper}>
            {filtered.map((adv) => {
              const isSettled = adv.status === 'SETTLED' || !!adv.settledClaim;

              return (
                <div
                  key={adv.id}
                  className={styles.mobileCard}
                  onClick={() => router.push(`/advances/${adv.id}`)}
                >
                  <div className={styles.mobileCardTop}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={styles.mobileCardNumber}>
                        {adv.advanceNumber}
                      </span>
                      <span
                        className={`${styles.statusPill} ${
                          adv.status === 'APPROVED' ? styles.statusApproved :
                          adv.status === 'PAID' ? styles.statusPaid :
                          adv.status === 'SETTLED' ? styles.statusSettled :
                          adv.status === 'PENDING' ? styles.statusPending :
                          adv.status === 'REJECTED' ? styles.statusRejected : styles.statusDraft
                        }`}
                      >
                        <span className={styles.statusDot}></span>
                        {adv.status}
                      </span>
                    </div>

                    <div className={styles.mobileCardAmount}>
                      ₹{parseFloat(adv.amount || 0).toLocaleString('en-IN', {
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>

                  <div className={styles.mobileCardPurpose}>
                    {adv.purpose || 'Site Cash Advance Request'}
                  </div>

                  <div className={styles.mobileCardMeta}>
                    <div className={styles.mobileCardMetaItem}>
                      <IconCalendar size={12} />
                      <span>
                        {new Date(adv.requestedDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>

                    {adv.customer && (
                      <div className={styles.mobileCardMetaItem}>
                        <IconBuilding size={12} />
                        <span>{adv.customer}</span>
                      </div>
                    )}

                    {adv.location && (
                      <div className={styles.mobileCardMetaItem}>
                        <IconMapPin size={12} />
                        <span>{adv.location}</span>
                      </div>
                    )}

                    {isApproverRole && adv.requester?.name && (
                      <div className={styles.mobileCardMetaItem}>
                        <IconUsers size={12} />
                        <span>{adv.requester.name}</span>
                      </div>
                    )}

                    {isSettled && adv.settledClaim && (
                      <div className={styles.mobileCardMetaItem} style={{ color: '#059669', fontWeight: 600 }}>
                        <span>✓ Settled #{adv.settledClaim.claimNumber}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModal && (
        <div className={styles.modalOverlay} onClick={() => setDeleteModal(null)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h3>Delete Advance Request?</h3>
            <p>
              This will permanently remove this draft advance request. This action cannot be undone.
            </p>
            <div className={styles.modalActions}>
              <button
                className={styles.clearFiltersBtn}
                onClick={() => setDeleteModal(null)}
              >
                Cancel
              </button>
              <button
                className={styles.deleteRowBtn}
                style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                onClick={() => handleDelete(deleteModal)}
                disabled={actionLoading === deleteModal}
              >
                {actionLoading === deleteModal ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
