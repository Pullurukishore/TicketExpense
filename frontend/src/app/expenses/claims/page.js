'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconPlus,
  IconExpenses,
  IconFileText,
  IconSearch,
  IconClock,
  IconCheckCircle,
  IconXCircle,
  IconMapPin,
  IconCalendar,
  IconArrowRight,
  IconRupee,
  IconTrendingUp,
  IconRefreshCw,
  IconDownload,
  IconX,
  IconChevronRight,
  IconBuilding,
  IconCar,
  IconWallet,
  IconPackage,
  IconFilter,
  IconPaperclip,
  IconEye,
  IconUpload,
} from '@/components/icons';
import ProofViewerModal from '@/components/ProofViewerModal';
import ImportExpensesModal from '@/components/ImportExpensesModal';
import { extractAllProofs } from '@/lib/proofUtils';

const STATUS_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'PAID', label: 'Paid' }
];

const CATEGORY_FILTERS = [
  { key: 'ALL', label: 'All Categories' },
  { key: 'DA', label: 'Daily Allowance (DA)' },
  { key: 'TRAVELLING', label: 'Travelling' },
  { key: 'ROOMS', label: 'Accommodations' },
  { key: 'OTHERS', label: 'Others' }
];

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [proofViewer, setProofViewer] = useState({
    open: false,
    proofs: [],
    index: 0,
    title: '',
    subtitle: '',
    onViewDetails: null,
  });
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  const isApproverRole = user?.role === 'ADMIN' || user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER';

  const statusFilters = useMemo(() => {
    if (isApproverRole) {
      return [
        { key: 'ALL', label: 'All' },
        { key: 'PENDING', label: 'Pending' },
        { key: 'APPROVED', label: 'Approved' },
        { key: 'REJECTED', label: 'Rejected' },
        { key: 'PAID', label: 'Paid' },
      ];
    }
    return [
      { key: 'ALL', label: 'All' },
      { key: 'PENDING', label: 'Pending' },
      { key: 'APPROVED', label: 'Approved' },
      { key: 'DRAFT', label: 'Draft' },
      { key: 'REJECTED', label: 'Rejected' },
      { key: 'PAID', label: 'Paid' },
    ];
  }, [isApproverRole]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchExpenses();
    }
  }, [isAuthenticated, user?.role]);

  const fetchExpenses = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const scope = isApproverRole ? '?all=true&limit=100' : '?limit=100';
      const res = await api.get(`/expenses${scope}`);
      setExpenses(res.data.expenses || []);
    } catch (err) {
      console.error('Failed to load expenses:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // KPI Overview calculations
  const stats = useMemo(() => {
    const list = isApproverRole ? expenses.filter((e) => e.status !== 'DRAFT') : expenses;
    const totalCount = list.length;
    let totalAmt = 0;
    let pendingCount = 0;
    let pendingAmt = 0;
    let approvedCount = 0;
    let approvedAmt = 0;

    list.forEach((e) => {
      const amt = parseFloat(e.totalAmount) || 0;
      totalAmt += amt;
      if (e.status === 'PENDING') {
        pendingCount++;
        pendingAmt += amt;
      }
      if (e.status === 'APPROVED' || e.status === 'PAID') {
        approvedCount++;
        approvedAmt += amt;
      }
    });

    return {
      totalCount,
      totalAmt,
      pendingCount,
      pendingAmt,
      approvedCount,
      approvedAmt,
    };
  }, [expenses, isApproverRole]);

  // Filter & Search & Sort logic
  const filtered = useMemo(() => {
    let list = expenses.filter((e) => {
      // Drafts are strictly private to service persons, never shown to Admin/Lead
      if (isApproverRole && e.status === 'DRAFT') {
        return false;
      }

      // Status filter
      if (filter !== 'ALL' && e.status !== filter) {
        return false;
      }

      // Category filter
      if (categoryFilter !== 'ALL') {
        const hasCategory = e.items?.some((item) => {
          const cat = item.category === 'TRAVEL' ? 'TRAVELLING' : item.category;
          return cat === categoryFilter;
        });
        if (!hasCategory) return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const claimNo = (e.claimNumber || '').toLowerCase();
        const purpose = (e.purpose || '').toLowerCase();
        const location = (e.location || '').toLowerCase();
        const customer = (e.customer || '').toLowerCase();
        const ticketNo = (e.ticketNo || '').toLowerCase();
        const machineNo = (e.machineNo || '').toLowerCase();
        const poSoNo = (e.poSoNo || '').toLowerCase();
        const submitterName = (e.submitter?.name || '').toLowerCase();
        const submitterCode = (e.submitter?.employeeCode || '').toLowerCase();

        return (
          claimNo.includes(q) ||
          purpose.includes(q) ||
          location.includes(q) ||
          customer.includes(q) ||
          ticketNo.includes(q) ||
          machineNo.includes(q) ||
          poSoNo.includes(q) ||
          submitterName.includes(q) ||
          submitterCode.includes(q)
        );
      }

      return true;
    });

    // Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.claimDate || b.createdAt) - new Date(a.claimDate || a.createdAt);
      }
      if (sortBy === 'oldest') {
        return new Date(a.claimDate || a.createdAt) - new Date(b.claimDate || b.createdAt);
      }
      if (sortBy === 'highest') {
        return (parseFloat(b.totalAmount) || 0) - (parseFloat(a.totalAmount) || 0);
      }
      if (sortBy === 'lowest') {
        return (parseFloat(a.totalAmount) || 0) - (parseFloat(b.totalAmount) || 0);
      }
      return 0;
    });

    return list;
  }, [expenses, filter, categoryFilter, searchQuery, sortBy]);

  // Export filtered expenses to CSV directly in browser
  const handleExportCSV = () => {
    if (!filtered.length) return;

    const headers = [
      'Claim Number',
      'PO / SO No',
      'Customer',
      'Date',
      'Purpose',
      'Ticket No',
      'Machine No',
      'Location',
      'Status',
      'Total Amount (INR)',
      'Line Items',
      'Submitter'
    ];
    const rows = filtered.map((e) => [
      e.claimNumber || '',
      `"${(e.poSoNo || '').replace(/"/g, '""')}"`,
      `"${(e.customer || '').replace(/"/g, '""')}"`,
      new Date(e.claimDate || e.createdAt).toLocaleDateString('en-IN'),
      `"${(e.purpose || '').replace(/"/g, '""')}"`,
      `"${(e.ticketNo || '').replace(/"/g, '""')}"`,
      `"${(e.machineNo || '').replace(/"/g, '""')}"`,
      `"${(e.location || '').replace(/"/g, '""')}"`,
      e.status || '',
      (parseFloat(e.totalAmount) || 0).toFixed(2),
      e.items?.length || 0,
      `"${(e.submitter?.name || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `raydoo_expenses_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const hasActiveFilters = filter !== 'ALL' || categoryFilter !== 'ALL' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setFilter('ALL');
    setCategoryFilter('ALL');
    setSearchQuery('');
  };

  const getCategoryIcon = (category) => {
    switch (category?.toUpperCase()) {
      case 'TRAVELLING':
      case 'TRAVEL':
        return <IconCar size={11} />;
      case 'ROOMS':
        return <IconBuilding size={11} />;
      case 'DA':
        return <IconWallet size={11} />;
      default:
        return <IconPackage size={11} />;
    }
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

        {/* Table Rows Skeleton */}
        <div className={styles.tableSkeletonWrapper}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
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
            <h1 className={styles.headerTitle}>Expense Claims</h1>
            <span className={styles.totalBadge}>
              {stats.totalCount} {stats.totalCount === 1 ? 'claim' : 'claims'} recorded
            </span>
          </div>
          <p className={styles.headerSub}>
            Manage, submit, and track reimbursement status across travel, rooms, and daily allowance
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            className={`${styles.refreshBtn} ${refreshing ? styles.refreshSpinning : ''}`}
            onClick={() => fetchExpenses(true)}
            aria-label="Refresh expense claims"
            title="Refresh expense claims"
            disabled={refreshing}
          >
            <IconRefreshCw size={15} />
          </button>

          {filtered.length > 0 && (
            <button
              className={styles.exportBtn}
              onClick={handleExportCSV}
              title="Export current view to CSV"
            >
              <IconDownload size={14} /> Export CSV
            </button>
          )}

          {isApproverRole && (
            <button
              className={styles.importBtn}
              onClick={() => setImportModalOpen(true)}
              title="Import Team Lead expenses from Excel (.xlsx)"
            >
              <IconUpload size={14} /> Import Excel
            </button>
          )}

          <button
            className={styles.newExpenseBtn}
            onClick={() => router.push('/expenses/new')}
          >
            <IconPlus size={15} /> New Expense Claim
          </button>
        </div>
      </div>

      {/* --- Interactive KPI Stats Overview Grid (Click-to-Filter) --- */}
      {/* --- Premium Dashboard-Style KPI Cards (Click-to-Filter) --- */}
      <div className={styles.statsGrid}>
        {/* Card 1: Total Claims */}
        <div
          className={`${styles.statCard} ${styles.cardBlue} ${filter === 'ALL' && categoryFilter === 'ALL' ? styles.statCardActive : ''}`}
          onClick={() => { setFilter('ALL'); setCategoryFilter('ALL'); }}
          role="button"
          tabIndex={0}
          title="Click to view all claims"
          onKeyDown={(e) => e.key === 'Enter' && setFilter('ALL')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Total Claims</span>
            <div className={styles.microIconBadge}>
              <IconExpenses size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>{stats.totalCount}</div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              ₹{stats.totalAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} total claimed
            </span>
          </div>
        </div>

        {/* Card 2: Total Claimed Value */}
        <div className={`${styles.statCard} ${styles.cardPurple}`}>
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Total Value</span>
            <div className={styles.microIconBadge}>
              <IconRupee size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            ₹{stats.totalAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.pillBadge}>
              {stats.totalCount} {stats.totalCount === 1 ? 'claim' : 'claims'} submitted
            </span>
          </div>
        </div>

        {/* Card 3: Pending Review */}
        <div
          className={`${styles.statCard} ${styles.cardAmber} ${filter === 'PENDING' ? styles.statCardActive : ''}`}
          onClick={() => setFilter(filter === 'PENDING' ? 'ALL' : 'PENDING')}
          role="button"
          tabIndex={0}
          title="Click to filter by pending claims"
          onKeyDown={(e) => e.key === 'Enter' && setFilter(filter === 'PENDING' ? 'ALL' : 'PENDING')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Pending Review</span>
            <div className={styles.microIconBadge}>
              <IconClock size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            {stats.pendingCount}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.pillBadge}>
              {stats.pendingCount > 0
                ? `● ₹${stats.pendingAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })} awaiting sign-off`
                : '✓ All caught up'}
            </span>
          </div>
        </div>

        {/* Card 4: Approved & Settled */}
        <div
          className={`${styles.statCard} ${styles.cardGreen} ${filter === 'APPROVED' ? styles.statCardActive : ''}`}
          onClick={() => setFilter(filter === 'APPROVED' ? 'ALL' : 'APPROVED')}
          role="button"
          tabIndex={0}
          title="Click to filter by approved claims"
          onKeyDown={(e) => e.key === 'Enter' && setFilter(filter === 'APPROVED' ? 'ALL' : 'APPROVED')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Approved / Settled</span>
            <div className={styles.microIconBadge}>
              <IconCheckCircle size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            ₹{stats.approvedAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              <span className={styles.checkMark}>✓</span> {stats.approvedCount} claims reimbursed
            </span>
          </div>
        </div>
      </div>

      {/* --- Search & Multi-Dimensional Controls Card --- */}
      <div className={styles.controlsCard}>
        <div className={styles.controlsTopRow}>
          {/* Search Input with quick clear */}
          <div className={styles.searchWrapper}>
            <IconSearch size={14} className={styles.searchIcon} />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search claim #, PO/SO no, customer, purpose, submitter..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                className={styles.clearSearchBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <IconX size={12} />
              </button>
            )}
          </div>

          {/* Sort By Dropdown */}
          <div className={styles.sortWrapper}>
            <span className={styles.sortLabel}>Sort:</span>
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

        {/* Status Filter Tabs & Category Filter Row */}
        <div className={styles.filterRowsWrapper}>
          {/* Status Segment */}
          <div className={styles.filterBar}>
            {statusFilters.map((f) => {
              const activeList = isApproverRole ? expenses.filter((e) => e.status !== 'DRAFT') : expenses;
              const count =
                f.key === 'ALL'
                  ? activeList.length
                  : activeList.filter((e) => e.status === f.key).length;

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

          {/* Category Dropdown / Pill Selector */}
          <div className={styles.categoryFilterBar}>
            <span className={styles.categoryFilterLabel}>
              <IconFilter size={12} />
            </span>
            {CATEGORY_FILTERS.map((c) => (
              <button
                key={c.key}
                className={`${styles.catPillBtn} ${categoryFilter === c.key ? styles.catPillActive : ''}`}
                onClick={() => setCategoryFilter(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Active Filters Reset Link */}
          {hasActiveFilters && (
            <button className={styles.resetFiltersBtn} onClick={resetFilters}>
              Clear filters ({filtered.length} of {expenses.length} results)
            </button>
          )}
        </div>
      </div>

      {/* --- Empty State --- */}
      {filtered.length === 0 ? (
        <div className={styles.emptyStateBox}>
          <div className={styles.emptyIconCircle}>
            <IconFileText size={36} />
          </div>
          <h3 className={styles.emptyStateTitle}>No expense claims found</h3>
          <p className={styles.emptyStateSub}>
            {searchQuery
              ? `No claims matched "${searchQuery}". Try adjusting your keywords or clearing the search.`
              : filter !== 'ALL'
              ? `There are currently no claims marked as "${filter}".`
              : categoryFilter !== 'ALL'
              ? `No claims found matching the "${categoryFilter}" category.`
              : 'You have not submitted any expense claims yet.'}
          </p>
          <div className={styles.emptyActionsRow}>
            {hasActiveFilters ? (
              <button className={styles.clearFiltersBtn} onClick={resetFilters}>
                Clear All Filters
              </button>
            ) : (
              <button
                className={styles.newExpenseBtn}
                onClick={() => router.push('/expenses/new')}
              >
                <IconPlus size={16} /> New Expense Claim
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* --- Desktop Table View (Full Width) --- */}
          <div className={styles.desktopTableWrapper}>
            <table className={styles.expensesTable}>
              <thead>
                <tr>
                  <th style={{ width: '140px' }}>Claim Number</th>
                  <th>Purpose / Title</th>
                  <th style={{ width: '155px' }}>Date & Location</th>
                  <th>Categories</th>
                  <th style={{ textAlign: 'center', width: '110px' }}>Status</th>
                  <th style={{ textAlign: 'right', width: '135px' }}>Total Amount</th>
                  <th style={{ textAlign: 'center', width: '44px' }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => {
                  const statusUpper = (exp.status || 'PENDING').toUpperCase();
                  const primaryCategory = exp.items?.[0]?.category || 'General';

                  return (
                    <tr
                      key={exp.id}
                      className={styles.tableRowClickable}
                      onClick={() => router.push(`/expenses/${exp.id}`)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && router.push(`/expenses/${exp.id}`)}
                    >
                      <td>
                        <div className={styles.claimColGroup}>
                          <span className={styles.claimNumberCell}>
                            {exp.claimNumber}
                          </span>
                          {exp.source === 'EXCEL_IMPORT' && (
                            <span className={styles.importSourceBadge} title="Imported from external Excel export">
                              Excel Import
                            </span>
                          )}
                          {exp.poSoNo && (
                            <span className={styles.poBadge} title={`Purchase Order / Sales Order: ${exp.poSoNo}`}>
                              <span className={styles.poTagIcon}>🏷️</span>
                              <span className={styles.poTagVal}>{exp.poSoNo}</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className={styles.purposeCellGroup}>
                          <span className={styles.purposeText}>
                            {exp.purpose || 'General Travel & Expense'}
                          </span>
                          <div className={styles.purposeSubLine}>
                            {exp.customer && (
                              <>
                                <strong style={{ color: '#2c2560' }}>{exp.customer}</strong>
                                <span className={styles.subDot}>•</span>
                              </>
                            )}
                            {exp.poSoNo && (
                              <>
                                <span className={styles.poSubPill} title={`PO / SO No: ${exp.poSoNo}`}>
                                  <span style={{ opacity: 0.75 }}>PO/SO:</span> {exp.poSoNo}
                                </span>
                                <span className={styles.subDot}>•</span>
                              </>
                            )}
                            {exp.ticketNo && (
                              <>
                                <span style={{ color: '#0d9488', fontWeight: 600 }}>🎫 {exp.ticketNo}</span>
                                <span className={styles.subDot}>•</span>
                              </>
                            )}
                            {exp.machineNo && (
                              <>
                                <span style={{ color: '#6366f1', fontWeight: 600 }}>⚙️ {exp.machineNo}</span>
                                <span className={styles.subDot}>•</span>
                              </>
                            )}
                            <span>{exp.items?.length || 0} line {exp.items?.length === 1 ? 'item' : 'items'}</span>
                            {exp.submitter?.name && (
                              <>
                                <span className={styles.subDot}>•</span>
                                <span className={styles.submitterName}>By {exp.submitter.name}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>
                        <div className={styles.dateLocationCell}>
                          <span className={styles.dateMainText}>
                            {new Date(exp.claimDate || exp.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                          {exp.location ? (
                            <span className={styles.locationTag}>
                              <IconMapPin size={10} /> {exp.location}
                            </span>
                          ) : (
                            <span className={styles.locationEmpty}>—</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className={styles.categoryChipsList}>
                          {exp.items && exp.items.length > 0 ? (
                            exp.items.slice(0, 3).map((item, i) => (
                              <span key={i} className={styles.categoryChip}>
                                {getCategoryIcon(item.category)}
                                <span>{item.category}</span>
                              </span>
                            ))
                          ) : (
                            <span className={styles.noCategoriesText}>—</span>
                          )}
                          {exp.items && exp.items.length > 3 && (
                            <span className={styles.moreCategoriesChip}>
                              +{exp.items.length - 3}
                            </span>
                          )}
                        </div>
                        {(() => {
                          const claimProofs = extractAllProofs(exp);
                          if (claimProofs.length === 0) return null;
                          return (
                            <button
                              type="button"
                              className={styles.proofPillBtn}
                              onClick={(e) => {
                                e.stopPropagation();
                                setProofViewer({
                                  open: true,
                                  proofs: claimProofs,
                                  index: 0,
                                  title: `Claim #${exp.claimNumber} Receipts`,
                                  subtitle: `Submitted by ${exp.submitter?.name || 'Employee'}`,
                                  onViewDetails: () => router.push(`/expenses/${exp.id}`),
                                });
                              }}
                              title={`Preview ${claimProofs.length} attached receipt(s) in fullscreen with zoom & rotate`}
                            >
                              <IconPaperclip size={11} />
                              <span>{claimProofs.length} {claimProofs.length === 1 ? 'proof' : 'proofs'}</span>
                              <span className={styles.proofEyeIcon}>👁️</span>
                            </button>
                          );
                        })()}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={`${styles.statusPill} ${
                            statusUpper === 'APPROVED' ? styles.statusApproved :
                            statusUpper === 'PENDING' ? styles.statusPending :
                            statusUpper === 'REJECTED' ? styles.statusRejected :
                            statusUpper === 'PAID' ? styles.statusPaid : styles.statusDraft
                          }`}
                        >
                          <span className={styles.statusDot} />
                          {statusUpper}
                        </span>
                      </td>

                      <td className={styles.tableAmountCell}>
                        ₹{Number(exp.totalAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <span className={styles.viewDetailsBtn}>
                          <IconChevronRight size={14} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Table Footer with Summary */}
            <div className={styles.tableFooter}>
              <span className={styles.tableCountSummary}>
                Showing <strong>{filtered.length}</strong> of <strong>{expenses.length}</strong> total claims
              </span>
              <span className={styles.tableTotalSum}>
                Subtotal: <strong>₹{filtered.reduce((acc, e) => acc + (parseFloat(e.totalAmount) || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>
              </span>
            </div>
          </div>

          {/* --- Mobile Cards List (Responsive on Phones & Tablets) --- */}
          <div className={styles.mobileListWrapper}>
            {filtered.map((exp) => {
              const statusUpper = (exp.status || 'PENDING').toUpperCase();

              return (
                <div
                  key={exp.id}
                  className={styles.mobileCard}
                  onClick={() => router.push(`/expenses/${exp.id}`)}
                  role="button"
                  tabIndex={0}
                >
                  <div
                    className={styles.statusBar}
                    data-status={statusUpper.toLowerCase()}
                  />

                  <div className={styles.mobileCardHeader}>
                    <div className={styles.mobileClaimRow}>
                      <span className={styles.mobileClaimNum}>{exp.claimNumber}</span>
                      {exp.poSoNo && (
                        <span className={styles.mobilePoBadge}>
                          🏷️ {exp.poSoNo}
                        </span>
                      )}
                    </div>
                    <span
                      className={`${styles.statusPill} ${
                        statusUpper === 'APPROVED' ? styles.statusApproved :
                        statusUpper === 'PENDING' ? styles.statusPending :
                        statusUpper === 'REJECTED' ? styles.statusRejected :
                        statusUpper === 'PAID' ? styles.statusPaid : styles.statusDraft
                      }`}
                    >
                      <span className={styles.statusDot} />
                      {statusUpper}
                    </span>
                  </div>

                  <div className={styles.mobilePurpose}>
                    {exp.purpose || 'General Travel & Expense'}
                  </div>

                  {(exp.customer || exp.ticketNo || exp.machineNo || exp.poSoNo) && (
                    <div className={styles.mobileTagsRow}>
                      {exp.customer && <span className={styles.mobileTagCustomer}>🏢 {exp.customer}</span>}
                      {exp.poSoNo && <span className={styles.mobileTagPo}>🏷️ {exp.poSoNo}</span>}
                      {exp.ticketNo && <span className={styles.mobileTagTicket}>🎫 {exp.ticketNo}</span>}
                      {exp.machineNo && <span className={styles.mobileTagMachine}>⚙️ {exp.machineNo}</span>}
                    </div>
                  )}

                  <div className={styles.mobileMetaRow}>
                    <span className={styles.mobileMetaItem}>
                      <IconCalendar size={13} />
                      <span>
                        {new Date(exp.claimDate || exp.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </span>

                    {exp.location && (
                      <span className={styles.mobileMetaItem}>
                        <IconMapPin size={13} />
                        <span>{exp.location}</span>
                      </span>
                    )}
                  </div>

                  {exp.items && exp.items.length > 0 && (
                    <div className={styles.categoryChipsList} style={{ marginBottom: 12 }}>
                      {exp.items.slice(0, 3).map((item, i) => (
                        <span key={i} className={styles.categoryChip}>
                          {getCategoryIcon(item.category)}
                          <span>{item.category}</span>
                        </span>
                      ))}
                      {exp.items.length > 3 && (
                        <span className={styles.moreCategoriesChip}>
                          +{exp.items.length - 3}
                        </span>
                      )}
                    </div>
                  )}

                  <div className={styles.mobileCardFooter}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={styles.mobileItemCount}>
                        {exp.items?.length || 0} line {exp.items?.length === 1 ? 'item' : 'items'}
                      </span>
                      {(() => {
                        const claimProofs = extractAllProofs(exp);
                        if (claimProofs.length === 0) return null;
                        return (
                          <button
                            type="button"
                            className={styles.proofPillBtn}
                            style={{ margin: 0, padding: '1px 6px', fontSize: '10px' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setProofViewer({
                                open: true,
                                proofs: claimProofs,
                                index: 0,
                                title: `Claim #${exp.claimNumber} Proofs`,
                                subtitle: `Submitted by ${exp.submitter?.name || 'Employee'}`,
                                onViewDetails: () => router.push(`/expenses/${exp.id}`),
                              });
                            }}
                            title={`Preview ${claimProofs.length} proof(s)`}
                          >
                            <IconPaperclip size={10} />
                            <span>{claimProofs.length}</span>
                          </button>
                        );
                      })()}
                    </div>
                    <span className={styles.mobileAmount}>
                      ₹{Number(exp.totalAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* --- Mobile Floating Action Button (FAB) --- */}
      <button
        className={styles.mobileFab}
        onClick={() => router.push('/expenses/new')}
        title="Create New Expense Claim"
        aria-label="Create New Expense Claim"
      >
        <IconPlus size={22} />
      </button>

      {/* --- Team Lead Excel Import Modal --- */}
      <ImportExpensesModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportSuccess={() => fetchExpenses(true)}
      />

      {/* --- Best-in-Class Proof Lightbox & Document Viewer --- */}
      <ProofViewerModal
        isOpen={proofViewer.open}
        onClose={() =>
          setProofViewer({
            open: false,
            proofs: [],
            index: 0,
            title: '',
            subtitle: '',
            onViewDetails: null,
          })
        }
        proofs={proofViewer.proofs}
        initialIndex={proofViewer.index}
        title={proofViewer.title}
        subtitle={proofViewer.subtitle}
        onViewDetails={proofViewer.onViewDetails}
      />
    </div>
  );
}
