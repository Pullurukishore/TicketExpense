'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconCheckCircle,
  IconXCircle,
  IconClock,
  IconFileText,
  IconAdvances,
  IconExpenses,
  IconSearch,
  IconEye,
  IconExternalLink,
  IconX,
  IconMapPin,
  IconAlertTriangle,
  IconCalendar,
  IconPaperclip,
  IconRupee,
  IconTag,
  IconBriefcase,
} from '@/components/icons';
import ProofViewerModal from '@/components/ProofViewerModal';
import { extractAllProofs } from '@/lib/proofUtils';

const API_BASE = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:5000';

/**
 * Extracts and deduplicates all receipts from claim.receipts and items[].receiptUrl
 */
function extractProofs(claim) {
  if (!claim) return [];
  const list = [];
  const seen = new Set();

  const addProof = (urlStr, label, category) => {
    if (!urlStr || typeof urlStr !== 'string') return;
    const clean = urlStr.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);

    const isPdf = clean.toLowerCase().split('?')[0].endsWith('.pdf');
    const fullUrl = clean.startsWith('http') || clean.startsWith('data:')
      ? clean
      : `${API_BASE}${clean.startsWith('/') ? '' : '/'}${clean}`;

    list.push({
      id: clean,
      rawUrl: clean,
      url: fullUrl,
      isPdf,
      label: label || (isPdf ? 'PDF Bill' : 'Receipt Photo'),
      category: category || null,
    });
  };

  // 1. Line items proofs
  if (Array.isArray(claim.items)) {
    claim.items.forEach((item) => {
      if (item.receiptUrl) {
        const parts = item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean);
        parts.forEach((pUrl, pIdx) => {
          const catLabel = item.category || 'Receipt';
          addProof(pUrl, `${catLabel}${parts.length > 1 ? ` #${pIdx + 1}` : ''}`, item.category);
        });
      }
    });
  }

  // 2. Claim-level proofs
  if (claim.receipts) {
    const parts = claim.receipts.split(',').map((u) => u.trim()).filter(Boolean);
    parts.forEach((pUrl, pIdx) => {
      addProof(pUrl, `Claim Proof ${parts.length > 1 ? `#${pIdx + 1}` : ''}`);
    });
  }

  return list;
}

export default function ApprovalsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('PENDING'); // PENDING | APPROVED | REJECTED | ALL
  const [typeFilter, setTypeFilter] = useState('ALL'); // ALL | EXPENSE | ADVANCE
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('table'); // 'table' (executive default) | 'card'
  const [actionLoading, setActionLoading] = useState(null);

  // Reject Modal state
  const [rejectModal, setRejectModal] = useState(null); // approval id
  const [rejectReason, setRejectReason] = useState('');

  // Best-in-class unified Proof Lightbox Modal state
  const [proofViewer, setProofViewer] = useState({
    open: false,
    proofs: [],
    index: 0,
    title: '',
    subtitle: '',
    onViewDetails: null,
  });

  useEffect(() => {
    fetchApprovals();
  }, [filter]);

  // Handle ESC key to close modal or lightbox
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (proofViewer.open) {
          setProofViewer({ open: false, proofs: [], index: 0, title: '', subtitle: '', onViewDetails: null });
        }
        if (rejectModal) {
          setRejectModal(null);
          setRejectReason('');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [proofViewer.open, rejectModal]);

  const fetchApprovals = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/expense-approvals?status=${filter}`);
      const payload = res.data;
      setApprovals(Array.isArray(payload) ? payload : (payload?.approvals || []));
    } catch (err) {
      console.error('Failed to load approvals:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (approvalIdOrItem) => {
    const item = typeof approvalIdOrItem === 'object'
      ? approvalIdOrItem
      : approvals.find((a) => a.id === approvalIdOrItem);
    const loadingKey = item?.id ?? approvalIdOrItem;
    setActionLoading(loadingKey);
    try {
      const isAdvance = item?.type === 'ADVANCE';
      const targetId = isAdvance
        ? (item?.advanceId || item?.advance?.id || item?.recordId || loadingKey)
        : (item?.claimId || item?.claim?.id || item?.recordId || loadingKey);
      const endpoint = isAdvance
        ? `/expense-approvals/advances/${targetId}/approve`
        : `/expense-approvals/expenses/${targetId}/approve`;
      await api.post(endpoint, { comments: 'Approved' });
      await fetchApprovals();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to approve request.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectReason.trim()) {
      alert('Please provide a reason for rejecting.');
      return;
    }
    const item = typeof rejectModal === 'object'
      ? rejectModal
      : approvals.find((a) => a.id === rejectModal);
    setActionLoading(item?.id ?? rejectModal);
    try {
      const isAdvance = item?.type === 'ADVANCE';
      const targetId = isAdvance
        ? (item?.advanceId || item?.advance?.id || item?.recordId || rejectModal)
        : (item?.claimId || item?.claim?.id || item?.recordId || rejectModal);
      const endpoint = isAdvance
        ? `/expense-approvals/advances/${targetId}/reject`
        : `/expense-approvals/expenses/${targetId}/reject`;
      await api.post(endpoint, { comments: rejectReason.trim() });
      setRejectModal(null);
      setRejectReason('');
      await fetchApprovals();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to reject request.');
    } finally {
      setActionLoading(null);
    }
  };

  // Status counts from current fetched list
  const counts = useMemo(() => {
    return {
      pending: approvals.filter((a) => a.action === 'PENDING').length,
      approved: approvals.filter((a) => a.action === 'APPROVED').length,
      rejected: approvals.filter((a) => a.action === 'REJECTED').length,
      total: approvals.length,
    };
  }, [approvals]);

  // KPI Calculations (based on pending approvals)
  const kpis = useMemo(() => {
    const pendingList = approvals.filter((a) => a.action === 'PENDING');
    let totalPendingAmount = 0;
    let pendingExpensesCount = 0;
    let pendingAdvancesCount = 0;

    pendingList.forEach((a) => {
      const isAdvance = a.type === 'ADVANCE';
      const amount = isAdvance ? a.advance?.amount || 0 : a.claim?.totalAmount || 0;
      totalPendingAmount += amount;
      if (isAdvance) {
        pendingAdvancesCount += 1;
      } else {
        pendingExpensesCount += 1;
      }
    });

    return {
      pendingTotal: pendingList.length,
      totalAmount: totalPendingAmount,
      expensesCount: pendingExpensesCount,
      advancesCount: pendingAdvancesCount,
    };
  }, [approvals]);

  // Filtered approvals based on Type and Search
  const filteredApprovals = useMemo(() => {
    let result = approvals;

    // Type filter
    if (typeFilter !== 'ALL') {
      result = result.filter((a) => (a.type || 'EXPENSE') === typeFilter);
    }

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((a) => {
        const isAdvance = a.type === 'ADVANCE';
        const submitter = isAdvance ? a.advance?.requester : a.claim?.submitter;
        const number = isAdvance ? a.advance?.advanceNumber : a.claim?.claimNumber;
        const customer = isAdvance ? a.advance?.customer : a.claim?.customer;
        const location = isAdvance ? a.advance?.location : a.claim?.location;
        const purpose = isAdvance ? a.advance?.purpose : a.claim?.purpose;
        const ticketNo = isAdvance ? a.advance?.ticketNo : a.claim?.ticketNo;

        return (
          submitter?.name?.toLowerCase().includes(q) ||
          submitter?.employeeCode?.toLowerCase().includes(q) ||
          number?.toLowerCase().includes(q) ||
          customer?.toLowerCase().includes(q) ||
          location?.toLowerCase().includes(q) ||
          purpose?.toLowerCase().includes(q) ||
          ticketNo?.toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [approvals, typeFilter, searchQuery]);

  const isAdmin = user?.role === 'ADMIN';

  const FILTERS = [
    { key: 'PENDING', label: 'Pending', icon: IconClock },
    { key: 'APPROVED', label: 'Approved', icon: IconCheckCircle },
    { key: 'REJECTED', label: 'Rejected', icon: IconXCircle },
    { key: 'ALL', label: 'All History', icon: IconFileText },
  ];

  const TYPE_FILTERS = [
    { key: 'ALL', label: 'All Requests' },
    { key: 'EXPENSE', label: 'Expense Claims', icon: IconExpenses },
    { key: 'ADVANCE', label: 'Advance Requests', icon: IconAdvances },
  ];

  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: '60vh' }}>
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  return (
    <div className="page-container animate-in">
      {/* Header */}
      <div className={styles.pageHeader}>
        <h1>{isAdmin ? 'Approvals Review Hub' : 'Pending Approvals'}</h1>
        <p>
          {isAdmin
            ? 'Review, verify proof receipts, and approve expense claims and advance requests across the organization'
            : "Review, inspect attached bills, and take approval actions on your team's requests"}
        </p>
      </div>

      {/* KPI Summary Cards */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconPending}`}>
            <IconClock size={22} />
          </div>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Pending Review</span>
            <span className={styles.kpiValue}>{kpis.pendingTotal}</span>
            <span className={styles.kpiSub}>Awaiting your decision</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconAmount}`}>
            <IconRupee size={22} />
          </div>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Pending Amount</span>
            <span className={styles.kpiValue}>₹{kpis.totalAmount.toLocaleString('en-IN')}</span>
            <span className={styles.kpiSub}>Total value awaiting approval</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconExpense}`}>
            <IconExpenses size={22} />
          </div>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Expense Claims</span>
            <span className={styles.kpiValue}>{kpis.expensesCount}</span>
            <span className={styles.kpiSub}>Requires receipt check</span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconAdvance}`}>
            <IconAdvances size={22} />
          </div>
          <div className={styles.kpiMeta}>
            <span className={styles.kpiLabel}>Advance Requests</span>
            <span className={styles.kpiValue}>{kpis.advancesCount}</span>
            <span className={styles.kpiSub}>Pre-trip fund requests</span>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className={styles.controlsBar}>
        {/* Search Input */}
        <div className={styles.searchRow}>
          <IconSearch size={18} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.searchInput}
            placeholder="Search by submitter name, employee code, claim #, advance #, customer, location, or purpose..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className={styles.searchClearBtn}
              onClick={() => setSearchQuery('')}
              title="Clear search"
            >
              <IconX size={16} />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className={styles.filtersRow}>
          {/* Status Tabs */}
          <div className={styles.filterGroup}>
            {FILTERS.map((f) => {
              const FilterIcon = f.icon;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`${styles.filterBtn} ${filter === f.key ? styles.filterActive : ''}`}
                  onClick={() => setFilter(f.key)}
                >
                  <FilterIcon size={14} />
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>

          {/* Type Filter */}
          <div className={styles.filterGroup}>
            {TYPE_FILTERS.map((tf) => (
              <button
                key={tf.key}
                type="button"
                className={`${styles.filterBtn} ${typeFilter === tf.key ? styles.filterActive : ''}`}
                onClick={() => setTypeFilter(tf.key)}
              >
                <span>{tf.label}</span>
              </button>
            ))}
          </div>

          {/* View Mode Switcher (Table vs Card) */}
          <div className={styles.viewModeToggle}>
            <button
              type="button"
              className={`${styles.viewToggleBtn} ${viewMode === 'table' ? styles.viewToggleActive : ''}`}
              onClick={() => setViewMode('table')}
              title="Table View (Executive Format)"
            >
              <IconFileText size={13} />
              <span>Table</span>
            </button>
            <button
              type="button"
              className={`${styles.viewToggleBtn} ${viewMode === 'card' ? styles.viewToggleActive : ''}`}
              onClick={() => setViewMode('card')}
              title="Card View (Side-by-Side)"
            >
              <IconExpenses size={13} />
              <span>Cards</span>
            </button>
          </div>
        </div>
      </div>

      {/* Approvals Content */}
      {filteredApprovals.length === 0 ? (
        <div className="empty-state">
          <div style={{ color: 'var(--text-muted)', opacity: 0.4, marginBottom: 12 }}>
            {filter === 'PENDING' ? <IconCheckCircle size={56} /> : <IconFileText size={56} />}
          </div>
          <h3>{filter === 'PENDING' ? 'All caught up!' : 'No requests found'}</h3>
          <p>
            {filter === 'PENDING'
              ? 'There are no pending approval requests matching your filter.'
              : 'Try changing your search terms or filter selection.'}
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* ==================== EXECUTIVE APPROVALS TABLE FORMAT ==================== */
        <div className={styles.tableCard}>
          <div className={styles.tableResponsiveWrapper}>
            <table className={styles.approvalsTable}>
              <thead>
                <tr>
                  <th style={{ width: '13%' }}>Type & Ref #</th>
                  <th style={{ width: '19%' }}>Claimant / Requester</th>
                  <th style={{ width: '16%' }}>Date & Site</th>
                  <th style={{ width: '18%' }}>Purpose & Summary</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>Amount</th>
                  <th style={{ width: '11%', textAlign: 'center' }}>Receipts</th>
                  <th style={{ width: '12%', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredApprovals.map((a) => {
                  const isAdvance = a.type === 'ADVANCE';
                  const submitterData = isAdvance ? a.advance?.requester : a.claim?.submitter;
                  const displayNumber = isAdvance ? a.advance?.advanceNumber : a.claim?.claimNumber;
                  const displayAmount = isAdvance ? a.advance?.amount : a.claim?.totalAmount;
                  const displayDate = isAdvance ? a.advance?.requestedDate : a.claim?.claimDate;
                  const displayPurpose = isAdvance ? a.advance?.purpose : a.claim?.purpose;
                  const displayCustomer = isAdvance ? a.advance?.customer : a.claim?.customer;
                  const displayLocation = isAdvance ? a.advance?.location : a.claim?.location;
                  const displayTicket = isAdvance ? a.advance?.ticketNo : a.claim?.ticketNo;
                  const displayMachine = !isAdvance ? a.claim?.machineNo : null;
                  const displayPoSo = isAdvance ? a.advance?.poSoNo : a.claim?.poSoNo;
                  const detailLink = isAdvance
                    ? `/advances/${a.advance?.id || a.advanceId}`
                    : `/expenses/${a.claim?.id || a.claimId}`;
                  const proofs = !isAdvance ? extractAllProofs(a.claim || a.expense || a) : [];

                  return (
                    <tr
                      key={a.id}
                      className={styles.tableRow}
                      onClick={() => router.push(detailLink)}
                    >
                      {/* Type & Ref */}
                      <td>
                        <div className={styles.tableTypeCol}>
                          <span
                            className={`${styles.typeBadge} ${
                              isAdvance ? styles.typeBadgeAdvance : styles.typeBadgeExpense
                            }`}
                          >
                            {isAdvance ? 'Advance' : 'Expense'}
                          </span>
                          <span className={styles.tableRefNum}>{displayNumber}</span>
                        </div>
                      </td>

                      {/* Submitter */}
                      <td>
                        <div className={styles.tableSubmitterCol}>
                          <div className={styles.tableAvatar}>
                            {submitterData?.name?.charAt(0)?.toUpperCase() || 'U'}
                          </div>
                          <div className={styles.tableSubmitterMeta}>
                            <span className={styles.tableSubmitterName}>
                              {submitterData?.name || 'Unknown User'}
                            </span>
                            <span className={styles.tableSubmitterSub}>
                              {submitterData?.phone || ''}
                              {isAdmin && a.approver?.name && (
                                <span>{submitterData?.phone ? ' • ' : ''}Lead: {a.approver.name}</span>
                              )}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Date & Site */}
                      <td>
                        <div className={styles.tableDateCol}>
                          <span className={styles.tableDate}>
                            {displayDate &&
                              new Date(displayDate).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                          </span>
                          {(displayCustomer || displayLocation) && (
                            <span className={styles.tableSite} title={`${displayCustomer || ''} ${displayLocation || ''}`}>
                              {displayCustomer || ''}
                              {displayCustomer && displayLocation ? ' • ' : ''}
                              {displayLocation || ''}
                            </span>
                          )}
                          {(displayTicket || displayMachine || displayPoSo) && (
                            <span className={styles.tableTechPill}>
                              {displayTicket ? `Tkt #${displayTicket}` : ''}
                              {displayTicket && (displayMachine || displayPoSo) ? ' | ' : ''}
                              {displayMachine ? `Mach: ${displayMachine}` : ''}
                              {displayMachine && displayPoSo ? ' | ' : ''}
                              {displayPoSo ? `PO/SO: ${displayPoSo}` : ''}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Purpose & Breakdown */}
                      <td>
                        <div className={styles.tablePurposeCol}>
                          <span className={styles.tablePurposeText} title={displayPurpose || ''}>
                            {displayPurpose || (isAdvance ? 'Trip Advance' : 'Service Visit')}
                          </span>
                          {!isAdvance && a.claim?.items && (
                            <span className={styles.tableItemsCount}>
                              {a.claim.items.length} item{a.claim.items.length > 1 ? 's' : ''} (
                              {Array.from(new Set(a.claim.items.map((i) => i.category))).join(', ')}
                              )
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Amount */}
                      <td style={{ textAlign: 'right' }}>
                        <span className={styles.tableAmount}>
                          ₹{displayAmount?.toLocaleString('en-IN', { maximumFractionDigits: 2 }) || '0'}
                        </span>
                      </td>

                      {/* Proofs / Receipts */}
                      <td style={{ textAlign: 'center' }}>
                        {proofs.length > 0 ? (
                          <button
                            type="button"
                            className={styles.tableProofBtn}
                            onClick={(e) => {
                              e.stopPropagation();
                              setProofViewer({
                                open: true,
                                proofs,
                                index: 0,
                                title: `${displayNumber} Receipts (${proofs.length})`,
                                subtitle: `Submitted by ${submitterData?.name || 'Employee'} • ₹${displayAmount?.toLocaleString('en-IN')}`,
                                onViewDetails: () => router.push(detailLink),
                              });
                            }}
                            title={`Preview ${proofs.length} receipt proof(s) with zoom & rotate`}
                          >
                            {!proofs[0].isPdf && (
                              <img src={proofs[0].url} alt="" className={styles.tableProofThumb} />
                            )}
                            <span>📎 {proofs.length} {proofs.length === 1 ? 'Proof' : 'Proofs'}</span>
                            <span className={styles.tableProofEye}>👁️</span>
                          </button>
                        ) : !isAdvance ? (
                          <span className={styles.tableNoProofTag}>No Proof</span>
                        ) : (
                          <span className={styles.tableAdvanceTag}>Advance</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'center' }}>
                        <div className={styles.tableActionsRow} onClick={(e) => e.stopPropagation()}>
                          {a.action === 'PENDING' ? (
                            <>
                              <button
                                type="button"
                                className={styles.tableApproveBtn}
                                onClick={() => handleApprove(a.id)}
                                disabled={actionLoading === a.id}
                                title="Approve this request"
                              >
                                {actionLoading === a.id ? (
                                  <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }}></span>
                                ) : (
                                  <>
                                    <IconCheckCircle size={13} />
                                    <span>Approve</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                className={styles.tableRejectBtn}
                                onClick={() => {
                                  setRejectModal(a.id);
                                  setRejectReason('');
                                }}
                                disabled={actionLoading === a.id}
                                title="Reject this request"
                              >
                                <IconXCircle size={13} />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : (
                            <span className={`badge badge-${a.action.toLowerCase()}`}>
                              {a.action}
                            </span>
                          )}
                          <Link
                            href={detailLink}
                            className={styles.tableViewLink}
                            title="View full details"
                          >
                            View &rarr;
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className={styles.list}>
          {filteredApprovals.map((a) => {
            const isAdvance = a.type === 'ADVANCE';
            const submitterData = isAdvance ? a.advance?.requester : a.claim?.submitter;
            const displayNumber = isAdvance ? a.advance?.advanceNumber : a.claim?.claimNumber;
            const displayAmount = isAdvance ? a.advance?.amount : a.claim?.totalAmount;
            const displayDate = isAdvance ? a.advance?.requestedDate : a.claim?.claimDate;
            const displayPurpose = isAdvance ? a.advance?.purpose : a.claim?.purpose;
            const displayCustomer = isAdvance ? a.advance?.customer : a.claim?.customer;
            const displayLocation = isAdvance ? a.advance?.location : a.claim?.location;
            const displayTicket = isAdvance ? a.advance?.ticketNo : a.claim?.ticketNo;
            const displayMachine = !isAdvance ? a.claim?.machineNo : null;
            const displayPoSo = isAdvance ? a.advance?.poSoNo : a.claim?.poSoNo;
            const detailLink = isAdvance
              ? `/expenses/advances/${a.advance?.id || a.advanceId}`
              : `/expenses/${a.claim?.id || a.claimId}`;

            // Extract all proof receipts for this item (if expense)
            const proofs = !isAdvance ? extractAllProofs(a.claim || a.expense || a) : [];

            return (
              <div key={a.id} className={styles.approvalCard}>
                {/* Top Bar: Submitter info and Status */}
                <div className={styles.cardTop}>
                  <div className={styles.submitter}>
                    <div className={styles.avatar}>
                      {submitterData?.name?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                    <div className={styles.submitterDetails}>
                      <span className={styles.submitterName}>{submitterData?.name || 'Unknown User'}</span>
                      <div className={styles.submitterMeta}>
                        {submitterData?.phone && <span>📞 {submitterData.phone}</span>}
                        {isAdmin && a.approver?.name && (
                          <span className={styles.assignedLead}>
                            • Assigned Lead: <strong>{a.approver.name}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={styles.badgesGroup}>
                    <span
                      className={`${styles.typeBadge} ${
                        isAdvance ? styles.typeBadgeAdvance : styles.typeBadgeExpense
                      }`}
                    >
                      {isAdvance ? (
                        <>
                          <IconAdvances size={13} /> Advance
                        </>
                      ) : (
                        <>
                          <IconExpenses size={13} /> Expense
                        </>
                      )}
                    </span>
                    <span className={`badge badge-${a.action.toLowerCase()}`}>{a.action}</span>
                    {proofs.length > 0 && (
                      <button
                        type="button"
                        className={styles.headerProofBtn}
                        onClick={() => {
                          const allProofs = extractAllProofs(a.claim || a.expense || a);
                          setProofViewer({
                            open: true,
                            proofs: allProofs.length > 0 ? allProofs : proofs,
                            index: 0,
                            title: `${displayNumber} Receipts`,
                            subtitle: `Submitted by ${submitterData?.name || 'Employee'}`,
                            onViewDetails: () => router.push(detailLink),
                          });
                        }}
                        title={`Click to preview ${proofs.length} receipt proof(s) in fullscreen with zoom & rotate`}
                      >
                        <IconPaperclip size={12} />
                        <span>{proofs.length} {proofs.length === 1 ? 'Proof' : 'Proofs'}</span>
                        <span className={styles.headerProofEye}>👁️</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Card Body with Pinned Side-by-Side Proof Showcase */}
                <div className={`${styles.cardBody} ${proofs.length > 0 ? styles.cardBodySplit : ''}`}>
                  <div className={styles.cardMainCol}>
                    {/* Hero row: Number, Date, and Amount */}
                    <div className={styles.heroRow}>
                      <div className={styles.numberAndDate}>
                        <span className={styles.itemNum}>{displayNumber}</span>
                        <span className={styles.itemDate}>
                          <IconCalendar size={13} />
                          {displayDate &&
                            new Date(displayDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                        </span>
                      </div>

                      <div className={styles.amountBox}>
                        <span className={styles.amountLabel}>Total Requested</span>
                        <span className={styles.amountValue}>
                          ₹{displayAmount?.toLocaleString('en-IN') || '0'}
                        </span>
                      </div>
                    </div>

                    {/* Metadata tags strip */}
                    {(displayCustomer || displayLocation || displayPurpose || displayTicket || displayMachine || (proofs.length === 0 && !isAdvance)) && (
                      <div className={styles.metaTagsRow}>
                        {displayPurpose && (
                          <span className={`${styles.metaTag} ${styles.metaTagHighlight}`}>
                            <IconBriefcase size={12} />
                            <span>{displayPurpose}</span>
                          </span>
                        )}
                        {displayCustomer && (
                          <span className={styles.metaTag}>
                            <strong>Customer:</strong> {displayCustomer}
                          </span>
                        )}
                        {displayLocation && (
                          <span className={styles.metaTag}>
                            <IconMapPin size={12} />
                            <span>{displayLocation}</span>
                          </span>
                        )}
                        {displayTicket && (
                          <span className={styles.metaTag}>
                            <IconTag size={12} />
                            <span>Ticket #{displayTicket}</span>
                          </span>
                        )}
                        {displayMachine && (
                          <span className={styles.metaTag}>
                            <span>Machine: {displayMachine}</span>
                          </span>
                        )}
                        {displayPoSo && (
                          <span className={styles.metaTag}>
                            <span>PO/SO: {displayPoSo}</span>
                          </span>
                        )}
                        {!isAdvance && proofs.length === 0 && (
                          <span className={styles.noProofsWarning}>
                            <IconAlertTriangle size={12} />
                            No receipts attached
                          </span>
                        )}
                      </div>
                    )}

                    {/* Line items preview (for expenses) */}
                    {!isAdvance && a.claim?.items && a.claim.items.length > 0 && (
                      <div className={styles.itemsSection}>
                        <span className={styles.itemsSectionTitle}>
                          Expense Breakdown ({a.claim.items.length} items)
                        </span>
                        <div className={styles.itemsPreviewList}>
                          {a.claim.items.map((item, idx) => (
                            <div key={idx} className={styles.previewItem}>
                              <span
                                className={`${styles.itemCatBadge} ${
                                  styles[`cat${item.category}`] || styles.catOTHERS
                                }`}
                              >
                                {item.category}
                              </span>
                              <span className={styles.itemDesc}>
                                {item.description || 'No description provided'}
                              </span>
                              <span className={styles.itemAmt}>
                                ₹{item.amount?.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Advance specific detail box */}
                    {isAdvance && (
                      <div className={styles.advanceBox}>
                        <div className={styles.advancePurpose}>
                          Advance Purpose: {a.advance?.purpose || 'Not specified'}
                        </div>
                        {a.advance?.notes && (
                          <div className={styles.advanceNotes}>
                            <strong>Requester Notes:</strong> {a.advance.notes}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Dedicated Pinned Proof Showcase (Right Column on desktop, Top on mobile) */}
                  {proofs.length > 0 && (
                    <div className={styles.cardProofCol}>
                      <ApprovalCardProofShowcase
                        proofs={proofs}
                        displayNumber={displayNumber}
                        submitterName={submitterData?.name}
                        displayAmount={displayAmount}
                        detailLink={detailLink}
                        setProofViewer={setProofViewer}
                        router={router}
                        styles={styles}
                      />
                    </div>
                  )}
                </div>

                {/* Bottom Actions Bar */}
                <div className={styles.cardActions}>
                  <Link href={detailLink} className={styles.viewBtn}>
                    View Full Details &rarr;
                  </Link>

                  {a.action === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        className={styles.rejectBtn}
                        onClick={() => {
                          setRejectModal(a.id);
                          setRejectReason('');
                        }}
                        disabled={actionLoading === a.id}
                      >
                        <IconXCircle size={16} /> Reject
                      </button>

                      <button
                        type="button"
                        className={styles.approveBtn}
                        onClick={() => handleApprove(a.id)}
                        disabled={actionLoading === a.id}
                      >
                        {actionLoading === a.id ? (
                          <>
                            <span
                              className="spinner"
                              style={{ width: 15, height: 15, borderWidth: 2 }}
                            ></span>
                            <span>Approving...</span>
                          </>
                        ) : (
                          <>
                            <IconCheckCircle size={16} /> Approve
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>

                {/* Review Comments Note (if already reviewed) */}
                {a.comments && a.action !== 'PENDING' && (
                  <div className={styles.commentBox}>
                    <strong>{a.action === 'APPROVED' ? 'Approved' : 'Rejected'} remarks:</strong>{' '}
                    {a.approver?.name ? `(${a.approver.name}) ` : ''}
                    {a.comments}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* BEST-IN-CLASS PROOF LIGHTBOX & DOCUMENT VIEWER */}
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

      {/* REJECT MODAL */}
      {rejectModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            setRejectModal(null);
            setRejectReason('');
          }}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalIcon}>
              <IconXCircle size={26} />
            </div>
            <h3>Reject Request</h3>
            <p>
              Please specify why this request is being rejected so the requester can make
              corrections and re-submit.
            </p>

            <textarea
              className="form-input"
              placeholder="e.g., Missing taxi bill proof or wrong customer visit selected..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              autoFocus
              style={{ width: '100%', resize: 'vertical', marginBottom: 6 }}
            />

            <div className={styles.modalActions}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setRejectModal(null);
                  setRejectReason('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleRejectConfirm}
                disabled={actionLoading === rejectModal || !rejectReason.trim()}
              >
                {actionLoading === rejectModal ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== PINNED APPROVAL PROOF SHOWCASE ====================
function ApprovalCardProofShowcase({
  proofs = [],
  displayNumber,
  submitterName,
  displayAmount,
  detailLink,
  setProofViewer,
  router,
  styles,
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const touchStartRef = useRef(null);
  if (!proofs || proofs.length === 0) return null;

  const total = proofs.length;
  const safeIdx = Math.min(Math.max(0, activeIdx), total - 1);
  const currentProof = proofs[safeIdx] || proofs[0];

  const handleTouchStart = (e) => {
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    }
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || total <= 1) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    if (Math.abs(deltaX) > 36 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
      if (deltaX < 0) {
        setActiveIdx((prev) => Math.min(total - 1, prev + 1));
      } else {
        setActiveIdx((prev) => Math.max(0, prev - 1));
      }
    }
    touchStartRef.current = null;
  };

  const handleOpenFullscreen = (idxToOpen = safeIdx) => {
    setProofViewer({
      open: true,
      proofs,
      index: idxToOpen,
      title: `${displayNumber} — Receipt ${idxToOpen + 1} of ${total}`,
      subtitle: `Submitted by ${submitterName || 'Employee'}${displayAmount ? ` • ₹${displayAmount.toLocaleString('en-IN')}` : ''}`,
      onViewDetails: () => router.push(detailLink),
    });
  };

  return (
    <div className={styles.cardProofShowcase}>
      {/* Top Banner of the Proof Showcase */}
      <div className={styles.proofShowcaseHeader}>
        <div className={styles.proofShowcaseTitle}>
          <IconPaperclip size={13} />
          <span>Receipt Proof</span>
          <span className={styles.proofShowcaseBadge}>
            {safeIdx + 1} of {total}
          </span>
        </div>
        <button
          type="button"
          className={styles.proofShowcaseExpandBtn}
          onClick={() => handleOpenFullscreen(safeIdx)}
          title="Open in fullscreen lightbox with zoom & rotate"
        >
          <IconEye size={12} />
          <span>Full View</span>
        </button>
      </div>

      {/* Main Preview Stage */}
      <div
        className={styles.proofShowcaseStage}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {total > 1 && (
          <>
            <button
              type="button"
              className={`${styles.showcaseNavBtn} ${styles.showcaseNavPrev}`}
              disabled={safeIdx === 0}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx((prev) => Math.max(0, prev - 1));
              }}
              title="Previous receipt"
            >
              ◀
            </button>
            <button
              type="button"
              className={`${styles.showcaseNavBtn} ${styles.showcaseNavNext}`}
              disabled={safeIdx === total - 1}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx((prev) => Math.min(total - 1, prev + 1));
              }}
              title="Next receipt"
            >
              ▶
            </button>
          </>
        )}

        {currentProof.isPdf ? (
          <div
            className={styles.showcasePdfBox}
            onClick={() => handleOpenFullscreen(safeIdx)}
          >
            <IconFileText size={32} color="#ef4444" />
            <span className={styles.showcasePdfLabel}>{currentProof.fileName || currentProof.label || 'PDF Bill'}</span>
            <span className={styles.showcasePdfPrompt}>Click to preview PDF</span>
          </div>
        ) : (
          <div
            className={styles.showcaseImgContainer}
            onClick={() => handleOpenFullscreen(safeIdx)}
            title="Click to zoom in fullscreen"
          >
            <img
              src={currentProof.url}
              alt={currentProof.label || 'Receipt Proof'}
              className={styles.showcaseImg}
            />
            <div className={styles.showcaseOverlay}>
              <IconEye size={16} />
              <span>Click to Zoom</span>
            </div>
          </div>
        )}
      </div>

      {/* Mini Filmstrip thumbnails if more than 1 proof */}
      {total > 1 && (
        <div className={styles.showcaseFilmstrip}>
          {proofs.map((p, idx) => (
            <button
              key={idx}
              type="button"
              className={`${styles.showcaseThumb} ${idx === safeIdx ? styles.showcaseThumbActive : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx(idx);
              }}
              title={p.label || `Receipt ${idx + 1}`}
            >
              {p.isPdf ? (
                <span style={{ fontSize: 9, fontWeight: 700, color: '#ef4444' }}>PDF</span>
              ) : (
                <img src={p.url} alt={`Receipt ${idx + 1}`} className={styles.showcaseThumbImg} />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
