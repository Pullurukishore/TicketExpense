'use client';

import { useState, useEffect, use, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft,
  IconCheckCircle,
  IconXCircle,
  IconClock,
  IconTrash,
  IconPaperclip,
  IconExternalLink,
  IconPrinter,
  IconCopy,
  IconRefreshCw,
  IconMapPin,
  IconCalendar,
  IconCar,
  IconBike,
  IconAuto,
  IconRapido,
  IconMetro,
  IconBus,
  IconTrain,
  IconPlane,
  IconBuilding,
  IconUtensils,
  IconPackage,
  IconMail,
  IconPhone,
  IconFileText,
  IconEye,
  IconX,
  IconDownload,
  IconAlertTriangle,
  IconUsers,
  IconWallet,
  IconTrendingUp,
  IconLayers,
  IconUserCheck,
  IconFilter,
  IconSearch,
  IconChevronDown,
} from '@/components/icons';
import ProofViewerModal from '@/components/ProofViewerModal';
import { extractAllProofs, resolveProofUrl } from '@/lib/proofUtils';

const STATUS_CONFIG = {
  DRAFT: {
    label: 'Draft',
    icon: IconClock,
    color: '#475569',
    lightBg: '#f8fafc',
    border: '#cbd5e1',
    gradient: 'linear-gradient(135deg, #475569 0%, #334155 100%)',
    badgeClass: 'badge-draft',
  },
  PENDING: {
    label: 'Pending Approval',
    icon: IconClock,
    color: '#d97706',
    lightBg: '#fffcf5',
    border: '#fde68a',
    gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    badgeClass: 'badge-pending',
  },
  APPROVED: {
    label: 'Approved',
    icon: IconCheckCircle,
    color: '#059669',
    lightBg: '#f0fdf4',
    border: '#a7f3d0',
    gradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    badgeClass: 'badge-approved',
  },
  REJECTED: {
    label: 'Rejected',
    icon: IconXCircle,
    color: '#e11d48',
    lightBg: '#fff1f2',
    border: '#fecdd3',
    gradient: 'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
    badgeClass: 'badge-rejected',
  },
  PAID: {
    label: 'Disbursed / Paid',
    icon: IconCheckCircle,
    color: '#0284c7',
    lightBg: '#f0f9ff',
    border: '#bae6fd',
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
    badgeClass: 'badge-paid',
  },
};

const CATEGORY_MAP = {
  DA: { label: 'Daily Allowance', icon: IconUtensils, color: '#f97316', cssClass: styles.catDA },
  TRAVELLING: { label: 'Travelling', icon: IconCar, color: '#3b82f6', cssClass: styles.catTravelling },
  ROOMS: { label: 'Rooms & Stay', icon: IconBuilding, color: '#8b5cf6', cssClass: styles.catRooms },
  OTHERS: { label: 'Others & Misc', icon: IconPackage, color: '#64748b', cssClass: styles.catOthers },
};

const TRAVEL_MODE_CONFIG = {
  'Bike (Mileage)': { label: 'Bike (Mileage)', icon: IconBike, color: '#ea580c', bg: '#fff7ed', border: '#ffedd5' },
  'Bike': { label: 'Bike (Mileage)', icon: IconBike, color: '#ea580c', bg: '#fff7ed', border: '#ffedd5' },
  'Car / Cab': { label: 'Car / Cab', icon: IconCar, color: '#2563eb', bg: '#eff6ff', border: '#dbeafe' },
  'Car': { label: 'Car / Cab', icon: IconCar, color: '#2563eb', bg: '#eff6ff', border: '#dbeafe' },
  'Auto': { label: 'Auto-Rickshaw', icon: IconAuto, color: '#ca8a04', bg: '#fefce8', border: '#fef08a' },
  'Rapido': { label: 'Rapido Bike', icon: IconRapido, color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  'Metro': { label: 'Metro Rail', icon: IconMetro, color: '#0891b2', bg: '#ecfeff', border: '#cffafe' },
  'Bus': { label: 'Bus Transit', icon: IconBus, color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  'Train': { label: 'Train / Rail', icon: IconTrain, color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  'Flight': { label: 'Flight', icon: IconPlane, color: '#db2777', bg: '#fdf2f8', border: '#fbcfe8' },
};

const parseTravelInfo = (description = '') => {
  if (!description) return { travelBadge: null, cleanDescription: '' };
  const match = description.match(/\[Travel:\s*([^\]]+)\]/i);
  if (!match) return { travelBadge: null, cleanDescription: description };

  const rawKey = match[1].trim();
  const config =
    TRAVEL_MODE_CONFIG[rawKey] || {
      label: rawKey,
      icon: IconCar,
      color: '#2563eb',
      bg: '#eff6ff',
      border: '#dbeafe',
    };

  const cleanDescription = description.replace(/\[Travel:\s*[^\]]+\]\s*\|?\s*/i, '').trim();
  return {
    travelBadge: config,
    cleanDescription,
  };
};

export default function ExpenseDetailPage({ params }) {
  const { id } = use(params);
  const { user } = useAuth();
  const router = useRouter();

  const isApproverRole = user?.role === 'ADMIN' || user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER';

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(isApproverRole ? '/expenses/approvals' : '/expenses/claims');
    }
  };

  const [expense, setExpense] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [poCopied, setPoCopied] = useState(false);
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'default', dir: 'asc' });

  // Best-in-class unified Proof Viewer Modal state
  const [proofViewer, setProofViewer] = useState({
    open: false,
    proofs: [],
    index: 0,
    title: '',
    subtitle: '',
  });

  // Approver review modal (Approve / Reject)
  const [reviewModal, setReviewModal] = useState({ open: false, type: 'APPROVE', approvalId: null });
  const [reviewComment, setReviewComment] = useState('');

  useEffect(() => {
    fetchExpense();
  }, [id]);

  const fetchExpense = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/expenses/${id}`);
      setExpense(res.data);
    } catch (err) {
      console.error('Failed to load expense:', err);
    } finally {
      setLoading(false);
    }
  };

  // Copy Claim Number to clipboard
  const handleCopyClaimNumber = () => {
    if (!expense?.claimNumber) return;
    navigator.clipboard.writeText(expense.claimNumber);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2500);
  };

  // Submit Draft
  const handleSubmitDraft = async () => {
    if (!confirm('Submit this expense claim for lead approval?')) return;
    setActionLoading(true);
    try {
      await api.post(`/expenses/${id}/submit`);
      await fetchExpense();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit expense.');
    } finally {
      setActionLoading(false);
    }
  };

  // Delete Draft
  const handleDeleteDraft = async () => {
    if (!confirm('Are you sure you want to permanently delete this draft claim?')) return;
    setActionLoading(true);
    try {
      await api.delete(`/expenses/${id}`);
      router.push(isApproverRole ? '/expenses/approvals' : '/expenses/claims');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete expense.');
      setActionLoading(false);
    }
  };

  // Direct Lead Approval
  const handleApproveAction = async () => {
    if (!reviewModal.approvalId) return;
    setActionLoading(true);
    try {
      await api.post(`/expense-approvals/expenses/${id}/approve`, {
        comments: reviewComment.trim() || 'Approved',
      });
      setReviewModal({ open: false, type: 'APPROVE', approvalId: null });
      setReviewComment('');
      await fetchExpense();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to approve expense.');
    } finally {
      setActionLoading(false);
    }
  };

  // Direct Lead Rejection
  const handleRejectAction = async () => {
    if (!reviewModal.approvalId) return;
    if (!reviewComment.trim()) {
      alert('Please provide a reason for rejecting this claim.');
      return;
    }
    setActionLoading(true);
    try {
      await api.post(`/expense-approvals/expenses/${id}/reject`, {
        comments: reviewComment.trim(),
      });
      setReviewModal({ open: false, type: 'REJECT', approvalId: null });
      setReviewComment('');
      await fetchExpense();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to reject expense.');
    } finally {
      setActionLoading(false);
    }
  };

  // Category Analytics & Metrics
  const analytics = useMemo(() => {
    if (!expense?.items || expense.items.length === 0) {
      return {
        categories: {},
        categoryStats: [],
        totalItems: 0,
        highestItem: 0,
        averageItem: 0,
      };
    }

    const categories = { DA: 0, TRAVELLING: 0, ROOMS: 0, OTHERS: 0 };
    let maxItem = 0;

    expense.items.forEach((item) => {
      const amt = parseFloat(item.amount) || 0;
      if (categories[item.category] !== undefined) {
        categories[item.category] += amt;
      } else {
        categories.OTHERS += amt;
      }
      if (amt > maxItem) maxItem = amt;
    });

    const total = expense.totalAmount || 1;
    const categoryStats = Object.keys(categories)
      .map((catKey) => {
        const amt = categories[catKey];
        const pct = Math.round((amt / total) * 100);
        return {
          key: catKey,
          label: CATEGORY_MAP[catKey]?.label || catKey,
          color: CATEGORY_MAP[catKey]?.color || '#64748b',
          amount: amt,
          percentage: pct,
        };
      })
      .filter((c) => c.amount > 0);

    return {
      categories,
      categoryStats,
      totalItems: expense.items.length,
      highestItem: maxItem,
      averageItem: Math.round(expense.totalAmount / expense.items.length),
    };
  }, [expense]);

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key !== key) return { key, dir: key === 'amount' ? 'desc' : 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return { key: 'default', dir: 'asc' };
    });
  };

  // Filtered & Sorted Line Items for Table and Cards
  const filteredItems = useMemo(() => {
    if (!expense?.items) return [];
    let items = expense.items;

    if (filterCategory !== 'ALL') {
      items = items.filter((item) => item.category === filterCategory);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      items = items.filter((item) => {
        const catLabel = (CATEGORY_MAP[item.category]?.label || item.category || '').toLowerCase();
        const desc = (item.description || '').toLowerCase();
        const amtStr = String(item.amount ?? '');
        const dateStr = item.expenseDate
          ? new Date(item.expenseDate).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }).toLowerCase()
          : '';
        return catLabel.includes(q) || desc.includes(q) || amtStr.includes(q) || dateStr.includes(q);
      });
    }

    if (sortConfig.key !== 'default') {
      const dir = sortConfig.dir === 'asc' ? 1 : -1;
      items = [...items].sort((a, b) => {
        if (sortConfig.key === 'amount') {
          return ((parseFloat(a.amount) || 0) - (parseFloat(b.amount) || 0)) * dir;
        }
        if (sortConfig.key === 'date') {
          return (new Date(a.expenseDate).getTime() - new Date(b.expenseDate).getTime()) * dir;
        }
        if (sortConfig.key === 'category') {
          const labelA = CATEGORY_MAP[a.category]?.label || a.category || '';
          const labelB = CATEGORY_MAP[b.category]?.label || b.category || '';
          return labelA.localeCompare(labelB) * dir;
        }
        return 0;
      });
    }

    return items;
  }, [expense?.items, filterCategory, searchQuery, sortConfig]);

  const filteredTotal = useMemo(() => {
    return filteredItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  }, [filteredItems]);

  const filteredReceiptsCount = useMemo(() => {
    return filteredItems.reduce((count, item) => {
      if (!item.receiptUrl) return count;
      const urls = item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean);
      return count + urls.length;
    }, 0);
  }, [filteredItems]);

  const totalReceiptsCount = useMemo(() => {
    if (!expense?.items) return 0;
    return expense.items.reduce((count, item) => {
      if (!item.receiptUrl) return count;
      const urls = item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean);
      return count + urls.length;
    }, 0);
  }, [expense?.items]);

  // Check if current logged-in user can approve or reject
  const pendingApprovalRecord = useMemo(() => {
    if (!expense?.approvals || expense.status !== 'PENDING') return null;
    return expense.approvals.find(
      (a) => a.action === 'PENDING' && (a.approverId === user?.id || user?.role === 'ADMIN' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER' || user?.role === 'LEAD')
    );
  }, [expense, user]);

  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: '60vh' }}>
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  if (!expense) {
    return (
      <div className="page-container">
        <div className="alert alert-error" style={{ margin: '40px auto', maxWidth: 600 }}>
          <IconAlertTriangle size={20} />
          <span>Expense claim not found or you do not have permission to view it.</span>
        </div>
        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <button className="btn btn-outline" onClick={handleBack}>
            <IconArrowLeft size={16} /> {isApproverRole ? 'Return to Approvals' : 'Return to Expenses'}
          </button>
        </div>
      </div>
    );
  }

  const currentStatusConfig = STATUS_CONFIG[expense.status] || STATUS_CONFIG.PENDING;
  const StatusIcon = currentStatusConfig.icon;

  // Stepper state computation
  const isDraft = expense.status === 'DRAFT';
  const isPending = expense.status === 'PENDING';
  const isApproved = expense.status === 'APPROVED';
  const isRejected = expense.status === 'REJECTED';
  const isPaid = expense.status === 'PAID';

  return (
    <div className={`animate-in ${styles.container}`}>
      {/* Official Print Header (Visible ONLY during printing) */}
      <div className={styles.printHeader}>
        <div className={styles.printLogoText}>RAYDOO EXPENSE REIMBURSEMENT VOUCHER</div>
        <div className={styles.printSubText}>Official Employee Claim & Audit Record</div>
        {expense.poSoNo && (
          <div className={styles.printPoSubText}>
            PO / SO Reference: <strong>{expense.poSoNo}</strong>
          </div>
        )}
      </div>

      {/* --- Top Navigation & Quick Actions Bar --- */}
      <div className={styles.topBar}>
        <div className={styles.navLeft}>
          <button className={styles.backBtn} onClick={handleBack}>
            <IconArrowLeft size={16} /> {isApproverRole ? 'Back to Approvals' : 'Back to Expenses'}
          </button>
          <div className={styles.breadcrumb}>
            <span
              className={styles.breadcrumbLink}
              onClick={() => router.push(isApproverRole ? '/expenses/approvals' : '/expenses/claims')}
            >
              {isApproverRole ? 'Approvals' : 'Expenses'}
            </span>
            <span>/</span>
            <span className={styles.breadcrumbCurrent}>{expense.claimNumber}</span>
          </div>
        </div>

        <div className={styles.topActions}>
          {totalReceiptsCount > 0 && (
            <button
              type="button"
              className={styles.headerProofBtn}
              onClick={() => {
                const allProofs = extractAllProofs(expense);
                setProofViewer({
                  open: true,
                  proofs: allProofs,
                  index: 0,
                  title: `Claim #${expense.claimNumber} Receipts`,
                  subtitle: `Submitted by ${expense.submitter?.name || 'Employee'}`,
                });
              }}
              title="Preview all attached proof receipts in fullscreen with zoom & rotate"
            >
              <IconEye size={15} />
              <span>View Proofs ({totalReceiptsCount})</span>
            </button>
          )}

          {copySuccess ? (
            <span className={styles.copyToast}>
              <IconCheckCircle size={14} /> Claim ID Copied!
            </span>
          ) : (
            <button className={styles.actionBtn} onClick={handleCopyClaimNumber} title="Copy Claim Number">
              <IconCopy size={15} /> Copy ID
            </button>
          )}

          <button className={styles.actionBtn} onClick={() => window.print()} title="Print Claim Voucher">
            <IconPrinter size={15} /> Print Voucher
          </button>

          <button className={styles.actionBtn} onClick={fetchExpense} title="Refresh details">
            <IconRefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* --- Executive Hero Banner --- */}
      <div
        className={styles.heroBanner}
        style={{
          borderLeftColor: currentStatusConfig.color,
          background: `linear-gradient(135deg, #ffffff 0%, ${currentStatusConfig.lightBg} 100%)`,
        }}
      >
        <div className={styles.heroLeft}>
          <div className={styles.heroClaimBadgeRow}>
            <span className={styles.claimNumberPill}>
              {expense.claimNumber}
            </span>
            {expense.poSoNo && (
              <span className={styles.heroPoBadge} title="Purchase Order / Sales Order Reference">
                <span className={styles.heroPoIcon}>🏷️</span>
                <span className={styles.heroPoLabel}>PO / SO:</span>
                <strong className={styles.heroPoVal}>{expense.poSoNo}</strong>
              </span>
            )}
            <span
              className={styles.statusPill}
              style={{
                color: currentStatusConfig.color,
                background: currentStatusConfig.lightBg,
                borderColor: currentStatusConfig.border,
              }}
            >
              <span className={styles.statusPulse} style={{ background: currentStatusConfig.color }}></span>
              <StatusIcon size={13} /> {currentStatusConfig.label}
            </span>
          </div>

          <h2 className={styles.heroPurpose}>
            {expense.purpose || 'General Service & Travel Expense Claim'}
          </h2>

          <div className={styles.heroMetaStrip}>
            <span className={styles.heroMetaItem}>
              <IconCalendar size={13} />
              <span>Visit Date: {new Date(expense.claimDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            </span>

            {expense.customer && (
              <span className={styles.heroMetaItem}>
                <IconBuilding size={13} />
                <span>Customer: <strong>{expense.customer}</strong></span>
              </span>
            )}

            {expense.poSoNo && (
              <span className={styles.heroMetaItem}>
                <IconFileText size={13} />
                <span>PO / SO: <strong style={{ color: '#92400e', fontFamily: 'monospace' }}>{expense.poSoNo}</strong></span>
              </span>
            )}

            {expense.location && (
              <span className={styles.heroMetaItem}>
                <IconMapPin size={13} />
                <span>Place: {expense.location}</span>
              </span>
            )}

            {expense.ticketNo && (
              <span className={styles.heroMetaItem}>
                <IconFileText size={13} />
                <span>Ticket: <strong>{expense.ticketNo}</strong></span>
              </span>
            )}

            {expense.machineNo && (
              <span className={styles.heroMetaItem}>
                <IconPackage size={13} />
                <span>Machine: <strong>{expense.machineNo}</strong></span>
              </span>
            )}

            {expense.submitter?.name && (
              <span className={styles.heroMetaItem}>
                <IconUsers size={13} />
                <span>Claimant: {expense.submitter.name}</span>
              </span>
            )}
          </div>
        </div>

        <div className={styles.heroRight}>
          <div className={styles.heroAmountBlock}>
            <span className={styles.heroAmountLabel}>Total Claim Amount</span>
            <span className={styles.heroAmountValue}>
              ₹{expense.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </span>
          </div>

          {pendingApprovalRecord && (
            <div className={styles.heroActionsRow}>
              <button
                className={styles.rejectBtn}
                onClick={() => {
                  setReviewComment('');
                  setReviewModal({ open: true, type: 'REJECT', approvalId: pendingApprovalRecord.id });
                }}
                disabled={actionLoading}
              >
                <IconXCircle size={14} /> Reject
              </button>
              <button
                className={styles.approveBtn}
                onClick={() => {
                  setReviewComment('Approved');
                  setReviewModal({ open: true, type: 'APPROVE', approvalId: pendingApprovalRecord.id });
                }}
                disabled={actionLoading}
              >
                <IconCheckCircle size={14} /> Approve Claim
              </button>
            </div>
          )}
        </div>
      </div>

      {/* --- Lifecycle Progress Tracker --- */}
      <div className={styles.stepperCard}>
        <div className={styles.stepperTitle}>
          <span>Claim Progress Lifecycle</span>
          <span>Status: {expense.status}</span>
        </div>

        {/* Desktop Stepper */}
        <div className={styles.desktopStepper}>
          <div className={styles.stepperTrack}>
            {/* Step 1: Created */}
            <div className={styles.stepItem}>
              <div className={`${styles.stepDot} ${styles.stepDotDone}`}>
                <IconCheckCircle size={14} />
              </div>
              <div className={styles.stepLabel}>Created</div>
              <div className={styles.stepSub}>
                {new Date(expense.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </div>
            </div>

            {/* Connector 1 */}
            <div
              className={`${styles.stepConnector} ${!isDraft ? styles.stepConnectorDone : ''
                }`}
              style={{ left: '12.5%', width: '25%' }}
            ></div>

            {/* Step 2: Submitted */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${!isDraft
                    ? styles.stepDotDone
                    : isDraft
                      ? styles.stepDotActive
                      : ''
                  }`}
              >
                {!isDraft ? <IconCheckCircle size={14} /> : 2}
              </div>
              <div className={styles.stepLabel}>Submitted</div>
              <div className={styles.stepSub}>
                {expense.submittedAt
                  ? new Date(expense.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                  : isDraft
                    ? 'Draft in progress'
                    : 'Pending'}
              </div>
            </div>

            {/* Connector 2 */}
            <div
              className={`${styles.stepConnector} ${isApproved || isPaid
                  ? styles.stepConnectorDone
                  : isPending
                    ? styles.stepConnectorCurrent
                    : ''
                }`}
              style={{ left: '37.5%', width: '25%' }}
            ></div>

            {/* Step 3: Review & Approval */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${isApproved || isPaid
                    ? styles.stepDotDone
                    : isRejected
                      ? styles.stepDotRejected
                      : isPending
                        ? styles.stepDotActive
                        : ''
                  }`}
              >
                {isApproved || isPaid ? (
                  <IconCheckCircle size={14} />
                ) : isRejected ? (
                  <IconXCircle size={14} />
                ) : (
                  3
                )}
              </div>
              <div className={styles.stepLabel}>
                {isRejected ? 'Rejected' : isApproved || isPaid ? 'Approved' : 'Lead Review'}
              </div>
              <div className={styles.stepSub}>
                {isRejected
                  ? 'Revision required'
                  : isApproved || isPaid
                    ? 'Lead verified'
                    : 'Awaiting team lead'}
              </div>
            </div>

            {/* Connector 3 */}
            <div
              className={`${styles.stepConnector} ${isPaid ? styles.stepConnectorDone : ''
                }`}
              style={{ left: '62.5%', width: '25%' }}
            ></div>

            {/* Step 4: Disbursed / Paid */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${isPaid ? styles.stepDotDone : ''
                  }`}
              >
                {isPaid ? <IconCheckCircle size={14} /> : 4}
              </div>
              <div className={styles.stepLabel}>Reimbursement</div>
              <div className={styles.stepSub}>
                {isPaid ? 'Payment Disbursed' : 'Awaiting payout'}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile App Native Vertical Timeline */}
        <div className={styles.mobileTimeline}>
          {/* Step 1: Created */}
          <div className={styles.timelineItem}>
            <div className={`${styles.timelineLine} ${!isDraft ? styles.timelineLineDone : ''}`}></div>
            <div className={`${styles.timelineDot} ${styles.stepDotDone}`}>
              <IconCheckCircle size={15} />
            </div>
            <div className={styles.timelineContent}>
              <div className={styles.timelineHeader}>
                <span className={styles.timelineTitle}>Claim Created</span>
                <span className={styles.timelineDate}>
                  {new Date(expense.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </span>
              </div>
              <div className={styles.timelineDesc}>
                Draft initiated by {expense.submitter?.name || 'Claimant'}
              </div>
            </div>
          </div>

          {/* Step 2: Submitted */}
          <div className={styles.timelineItem}>
            <div className={`${styles.timelineLine} ${isApproved || isPaid ? styles.timelineLineDone : ''}`}></div>
            <div
              className={`${styles.timelineDot} ${!isDraft ? styles.stepDotDone : styles.stepDotActive
                }`}
            >
              {!isDraft ? <IconCheckCircle size={15} /> : 2}
            </div>
            <div className={styles.timelineContent}>
              <div className={styles.timelineHeader}>
                <span className={styles.timelineTitle}>Submitted for Approval</span>
                <span className={styles.timelineDate}>
                  {expense.submittedAt
                    ? new Date(expense.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                    : 'Draft'}
                </span>
              </div>
              <div className={styles.timelineDesc}>
                {expense.submittedAt ? 'Sent to Team Lead for review' : 'Draft stage in progress'}
              </div>
            </div>
          </div>

          {/* Step 3: Review & Approval */}
          <div className={styles.timelineItem}>
            <div className={`${styles.timelineLine} ${isPaid ? styles.timelineLineDone : ''}`}></div>
            <div
              className={`${styles.timelineDot} ${isApproved || isPaid
                  ? styles.stepDotDone
                  : isRejected
                    ? styles.stepDotRejected
                    : isPending
                      ? styles.stepDotActive
                      : ''
                }`}
            >
              {isApproved || isPaid ? (
                <IconCheckCircle size={15} />
              ) : isRejected ? (
                <IconXCircle size={15} />
              ) : (
                3
              )}
            </div>
            <div className={styles.timelineContent}>
              <div className={styles.timelineHeader}>
                <span className={styles.timelineTitle}>
                  {isRejected ? 'Claim Rejected' : isApproved || isPaid ? 'Claim Approved' : 'Lead Review'}
                </span>
                <span className={styles.timelineDate}>
                  {expense.approvals?.[0]?.actionDate
                    ? new Date(expense.approvals[0].actionDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                    : isPending
                      ? 'In Review'
                      : 'Queued'}
                </span>
              </div>
              <div className={styles.timelineDesc}>
                {expense.approvals?.[0]?.approver?.name
                  ? `Reviewed by ${expense.approvals[0].approver.name}`
                  : 'Awaiting team lead review'}
              </div>
            </div>
          </div>

          {/* Step 4: Reimbursement */}
          <div className={styles.timelineItem}>
            <div
              className={`${styles.timelineDot} ${isPaid ? styles.stepDotDone : ''
                }`}
            >
              {isPaid ? <IconCheckCircle size={15} /> : 4}
            </div>
            <div className={styles.timelineContent}>
              <div className={styles.timelineHeader}>
                <span className={styles.timelineTitle}>Reimbursement</span>
                <span className={styles.timelineDate}>{isPaid ? 'Settled' : 'Pending'}</span>
              </div>
              <div className={styles.timelineDesc}>
                {isPaid ? 'Payment successfully disbursed' : 'Awaiting payout processing'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* --- Direct Lead Approver Action Panel (If Pending & Logged-in is Approver/Admin) --- */}
      {pendingApprovalRecord && (
        <div className={styles.approverActionCard}>
          <div className={styles.approverText}>
            <span className={styles.approverBadge}>
              <IconClock size={12} /> Pending Your Review
            </span>
            <div className={styles.approverHeading}>Approve or Reject this Claim</div>
            <div className={styles.approverSub}>
              Review the line items, category breakdown, and proof receipts below before making a decision.
            </div>
          </div>

          <div className={styles.approverBtns}>
            {totalReceiptsCount > 0 && (
              <button
                type="button"
                className={styles.headerProofBtn}
                style={{ padding: '8px 14px', fontSize: '0.85rem' }}
                onClick={() => {
                  const allProofs = extractAllProofs(expense);
                  setProofViewer({
                    open: true,
                    proofs: allProofs,
                    index: 0,
                    title: `Claim #${expense.claimNumber} Receipts`,
                    subtitle: `Submitted by ${expense.submitter?.name || 'Employee'} • ₹${expense.totalAmount?.toLocaleString('en-IN')}`,
                  });
                }}
                title="Preview all receipts in fullscreen with zoom & rotate"
              >
                <IconEye size={15} />
                <span>Preview Receipts ({totalReceiptsCount})</span>
              </button>
            )}

            <button
              className={styles.rejectBtn}
              onClick={() => {
                setReviewComment('');
                setReviewModal({ open: true, type: 'REJECT', approvalId: pendingApprovalRecord.id });
              }}
              disabled={actionLoading}
            >
              <IconXCircle size={16} /> Reject Claim
            </button>

            <button
              className={styles.approveBtn}
              onClick={() => {
                setReviewComment('Approved');
                setReviewModal({ open: true, type: 'APPROVE', approvalId: pendingApprovalRecord.id });
              }}
              disabled={actionLoading}
            >
              <IconCheckCircle size={16} /> Approve Claim
            </button>
          </div>
        </div>
      )}

      {/* --- 2-Column Info Grid: Claimant Profile & Approver Summary --- */}
      <div className={styles.infoGrid}>
        {/* Claimant Profile Card */}
        <div className={styles.profileCard}>
          <div className={styles.cardHeaderSmall}>
            <span>Submitted By</span>
            <span className="badge badge-primary">Claimant Profile</span>
          </div>

          <div className={styles.claimantRow}>
            <div className={styles.claimantAvatar}>
              {expense.submitter?.name?.charAt(0)?.toUpperCase() || <IconUsers size={16} />}
            </div>
            <div className={styles.claimantMeta}>
              <div className={styles.claimantName}>
                <span>{expense.submitter?.name || 'Unknown Submitter'}</span>
              </div>

              <div className={styles.claimantContacts}>
                {expense.submitter?.email && (
                  <a href={`mailto:${expense.submitter.email}`} className={styles.contactLink} title="Send email">
                    <IconMail size={12} /> {expense.submitter.email}
                  </a>
                )}
                {expense.submitter?.phone && (
                  <a href={`tel:${expense.submitter.phone}`} className={styles.contactLink} title="Call employee">
                    <IconPhone size={12} /> {expense.submitter.phone}
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Claim Reviewer / Destination Summary Card */}
        <div className={styles.profileCard}>
          <div className={styles.cardHeaderSmall}>
            <span>Review & Routing Details</span>
            <span className="badge badge-secondary">Audit Trail</span>
          </div>

          <div className={styles.profileDetailList}>
            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <IconUserCheck size={13} color="var(--primary)" />
                <span>Assigned Approver</span>
              </span>
              <span className={styles.profileDetailValue}>
                <span className={styles.statusDotActive}></span>
                <span>{expense.approvals?.[0]?.approver?.name || 'Designated Team Lead'}</span>
              </span>
            </div>

            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <IconClock size={13} color="var(--text-muted)" />
                <span>Submission Time</span>
              </span>
              <span className={styles.profileDetailValue} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {expense.submittedAt
                  ? new Date(expense.submittedAt).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                  : 'Draft (Not submitted)'}
              </span>
            </div>

            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <IconBuilding size={13} color="var(--primary)" />
                <span>Customer</span>
              </span>
              <span className={styles.profileDetailValue} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {expense.customer || '—'}
              </span>
            </div>

            {expense.ticketNo && (
              <div className={styles.profileDetailItem}>
                <span className={styles.profileDetailLabel}>
                  <IconFileText size={13} color="var(--primary)" />
                  <span>Ticket No</span>
                </span>
                <span className={styles.profileDetailValue} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  {expense.ticketNo}
                </span>
              </div>
            )}

            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <IconPackage size={13} color="var(--accent-purple, #8b5cf6)" />
                <span>Machine No</span>
              </span>
              <span className={styles.profileDetailValue} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {expense.machineNo || '—'}
              </span>
            </div>

            {expense.poSoNo && (
              <div className={`${styles.profileDetailItem} ${styles.poHighlightRow}`}>
                <span className={styles.profileDetailLabel}>
                  <span className={styles.poMicroIcon}>🏷️</span>
                  <span style={{ fontWeight: 700, color: '#92400e' }}>PO / SO No</span>
                </span>
                <div className={styles.poDetailValGroup}>
                  <span className={styles.poDetailPill}>{expense.poSoNo}</span>
                  <button
                    type="button"
                    className={styles.poCopyBtn}
                    onClick={() => {
                      navigator.clipboard.writeText(expense.poSoNo);
                      setPoCopied(true);
                      setTimeout(() => setPoCopied(false), 2000);
                    }}
                    title="Copy PO / SO number"
                  >
                    {poCopied ? '✓ Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            )}

            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <IconMapPin size={13} color="var(--accent-emerald)" />
                <span>Place / Site Location</span>
              </span>
              <span className={styles.profileDetailValue} style={{ color: 'var(--primary)' }}>
                {expense.location || 'Local / On-Duty HQ'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* --- Financial Analytics & Category Breakdown Bar --- */}
      <div className={styles.analyticsCard}>
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <div className={styles.metricIconCircle} style={{ background: 'rgba(99, 102, 241, 0.12)', color: 'var(--primary)' }}>
              <IconWallet size={16} />
            </div>
            <div className={styles.metricContent}>
              <span className={styles.metricLabel}>Total Claim</span>
              <span className={styles.metricValue} style={{ color: 'var(--primary)' }}>
                ₹{expense.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
              <span className={styles.metricSub}>Overall claim value</span>
            </div>
          </div>

          <div className={styles.metricCard}>
            <div className={styles.metricIconCircle} style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#2563eb' }}>
              <IconLayers size={16} />
            </div>
            <div className={styles.metricContent}>
              <span className={styles.metricLabel}>Line Items</span>
              <span className={styles.metricValue}>{analytics.totalItems} entries</span>
              <span className={styles.metricSub}>{analytics.categoryStats.length} spending categories</span>
            </div>
          </div>

          <div className={styles.metricCard}>
            <div className={styles.metricIconCircle} style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
              <IconTrendingUp size={16} />
            </div>
            <div className={styles.metricContent}>
              <span className={styles.metricLabel}>Highest Single Item</span>
              <span className={styles.metricValue}>
                ₹{analytics.highestItem.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
              <span className={styles.metricSub}>Maximum line expense</span>
            </div>
          </div>

          <div className={styles.metricCard}>
            <div className={styles.metricIconCircle} style={{ background: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed' }}>
              <IconUtensils size={16} />
            </div>
            <div className={styles.metricContent}>
              <span className={styles.metricLabel}>Average Per Item</span>
              <span className={styles.metricValue}>
                ₹{analytics.averageItem.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
              <span className={styles.metricSub}>Avg per claim entry</span>
            </div>
          </div>
        </div>

        {/* Proportional Segmented Category Bar */}
        <div className={styles.categoryBarContainer}>
          <div className={styles.categoryBarHeader}>
            <span>Category Spending Distribution</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'none', fontWeight: 600 }}>
              {filterCategory === 'ALL' ? 'Showing all categories' : `Filtered by: ${CATEGORY_MAP[filterCategory]?.label || filterCategory}`}
            </span>
          </div>

          <div className={styles.categoryBar}>
            {analytics.categoryStats.map((cat) => (
              <div
                key={cat.key}
                className={styles.catBarSegment}
                style={{
                  width: `${cat.percentage}%`,
                  backgroundColor: cat.color,
                  cursor: 'pointer',
                }}
                title={`${cat.label}: ₹${cat.amount.toLocaleString('en-IN')} (${cat.percentage}%) - Click to filter`}
                onClick={() => setFilterCategory((prev) => (prev === cat.key ? 'ALL' : cat.key))}
              ></div>
            ))}
          </div>

          <div className={styles.catPillsList}>
            {analytics.categoryStats.map((cat) => {
              const isSelected = filterCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  className={`${styles.catPill} ${isSelected ? styles.catPillActive : ''}`}
                  onClick={() => setFilterCategory((prev) => (prev === cat.key ? 'ALL' : cat.key))}
                  title={`Click to filter by ${cat.label}`}
                >
                  <span className={styles.catColorDot} style={{ backgroundColor: cat.color }}></span>
                  <span>{cat.label}</span>
                  <span className={styles.catPillAmt}>₹{cat.amount.toLocaleString('en-IN', { minimumFractionDigits: 0 })}</span>
                  <span className={styles.catPillPct}>({cat.percentage}%)</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* --- Itemized Expenses Card & Table --- */}
      <div className={styles.tableCard}>
        {/* Table Toolbar & Category Filter Tabs */}
        <div className={styles.tableToolbar}>
          <div className={styles.tableToolbarTop}>
            <div className={styles.tableToolbarLeft}>
              <div className={styles.tableTitle}>
                <IconFileText size={20} color="var(--primary)" />
                <span>Itemized Expenses</span>
              </div>
              <span className={styles.itemsCountBadge}>
                {filteredItems.length} {filteredItems.length === 1 ? 'item' : 'items'}
                {(filterCategory !== 'ALL' || searchQuery.trim()) ? ` of ${expense.items?.length || 0}` : ''}
              </span>
              {totalReceiptsCount > 0 ? (
                <button
                  type="button"
                  className={styles.toolbarProofBtn}
                  onClick={() => {
                    const allProofs = extractAllProofs(expense);
                    setProofViewer({
                      open: true,
                      proofs: allProofs,
                      index: 0,
                      title: `Claim #${expense.claimNumber} Receipts`,
                      subtitle: `Submitted by ${expense.submitter?.name || 'Employee'}`,
                    });
                  }}
                  title="Preview all receipts in fullscreen with zoom & rotate"
                >
                  <IconEye size={14} />
                  <span>Preview All {totalReceiptsCount} {totalReceiptsCount === 1 ? 'Proof' : 'Proofs'}</span>
                </button>
              ) : (
                <span className={styles.receiptsCountBadge}>
                  <IconPaperclip size={13} />
                  <span>No proofs attached</span>
                </span>
              )}
            </div>

            {/* Quick Search Box */}
            <div className={styles.tableSearchWrap}>
              <IconSearch size={15} className={styles.tableSearchIcon} />
              <input
                type="text"
                className={styles.tableSearchInput}
                placeholder="Search particulars, date, amount..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search itemized expenses"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.tableSearchClear}
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <IconX size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Filter Pills */}
          <div className={styles.tableFilterGroup}>
            <button
              type="button"
              className={`${styles.tableFilterTab} ${filterCategory === 'ALL' ? styles.tableFilterTabActive : ''}`}
              onClick={() => setFilterCategory('ALL')}
            >
              <IconFilter size={13} />
              <span>All ({expense.items?.length || 0})</span>
            </button>
            {analytics.categoryStats.map((cat) => {
              const count = expense.items?.filter((i) => i.category === cat.key).length || 0;
              return (
                <button
                  key={cat.key}
                  type="button"
                  className={`${styles.tableFilterTab} ${filterCategory === cat.key ? styles.tableFilterTabActive : ''}`}
                  onClick={() => setFilterCategory(cat.key)}
                >
                  <span className={styles.catColorDot} style={{ backgroundColor: cat.color }}></span>
                  <span>{cat.label} ({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Table View */}
        <div className={styles.tableWrapper}>
          {filteredItems.length === 0 ? (
            <div className={styles.emptyStateContainer}>
              <IconPackage size={42} />
              <div className={styles.emptyStateText}>
                {searchQuery.trim()
                  ? `No line items matching "${searchQuery.trim()}".`
                  : `No expenses found under ${CATEGORY_MAP[filterCategory]?.label || filterCategory}.`}
              </div>
              <button
                type="button"
                className={styles.emptyStateResetBtn}
                onClick={() => {
                  setFilterCategory('ALL');
                  setSearchQuery('');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <table className={styles.itemTable}>
              <thead>
                <tr>
                  <th style={{ width: '64px', textAlign: 'center' }}>#</th>
                  <th style={{ width: '210px' }}>
                    <button
                      type="button"
                      className={styles.sortableHeaderBtn}
                      onClick={() => handleSort('category')}
                      title="Sort by category"
                    >
                      <span>Category & Mode</span>
                      <IconChevronDown
                        size={14}
                        className={`${styles.sortChevron} ${
                          sortConfig.key === 'category'
                            ? sortConfig.dir === 'asc'
                              ? styles.sortChevronAsc
                              : styles.sortChevronDesc
                            : ''
                        }`}
                      />
                    </button>
                  </th>
                  <th style={{ width: '160px' }}>
                    <button
                      type="button"
                      className={styles.sortableHeaderBtn}
                      onClick={() => handleSort('date')}
                      title="Sort by expense date"
                    >
                      <span>Expense Date</span>
                      <IconChevronDown
                        size={14}
                        className={`${styles.sortChevron} ${
                          sortConfig.key === 'date'
                            ? sortConfig.dir === 'asc'
                              ? styles.sortChevronAsc
                              : styles.sortChevronDesc
                            : ''
                        }`}
                      />
                    </button>
                  </th>
                  <th>Particulars & Remarks</th>
                  <th style={{ width: '170px' }}>Proof / Receipts</th>
                  <th style={{ width: '155px', textAlign: 'right' }}>
                    <button
                      type="button"
                      className={`${styles.sortableHeaderBtn} ${styles.sortableHeaderRight}`}
                      onClick={() => handleSort('amount')}
                      title="Sort by amount"
                    >
                      <span>Amount</span>
                      <IconChevronDown
                        size={14}
                        className={`${styles.sortChevron} ${
                          sortConfig.key === 'amount'
                            ? sortConfig.dir === 'asc'
                              ? styles.sortChevronAsc
                              : styles.sortChevronDesc
                            : ''
                        }`}
                      />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item, idx) => {
                  const catConfig = CATEGORY_MAP[item.category] || CATEGORY_MAP.OTHERS;
                  const CatIcon = catConfig.icon;
                  const travelInfo = parseTravelInfo(item.description);
                  const TravelIcon = travelInfo.travelBadge ? travelInfo.travelBadge.icon : null;
                  const proofUrls = item.receiptUrl
                    ? item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean)
                    : [];
                  const itemDate = new Date(item.expenseDate);
                  const sharePct = expense.totalAmount > 0
                    ? Math.round(((parseFloat(item.amount) || 0) / expense.totalAmount) * 100)
                    : 0;

                  return (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center' }}>
                        <span className={styles.rowIdx}>{String(idx + 1).padStart(2, '0')}</span>
                      </td>
                      <td>
                        <div className={styles.categoryCellStack}>
                          <span className={`${styles.categoryTag} ${catConfig.cssClass}`}>
                            <CatIcon size={15} />
                            <span>{catConfig.label}</span>
                          </span>
                          {travelInfo.travelBadge && (
                            <span
                              className={styles.travelBadgePill}
                              style={{
                                color: travelInfo.travelBadge.color,
                                background: travelInfo.travelBadge.bg,
                                borderColor: travelInfo.travelBadge.border,
                              }}
                            >
                              <TravelIcon size={13} />
                              <span>{travelInfo.travelBadge.label}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className={styles.itemDateStack}>
                          <span className={styles.itemDateBadge}>
                            <IconCalendar size={14} />
                            <span>
                              {itemDate.toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </span>
                          <span className={styles.itemWeekday}>
                            {itemDate.toLocaleDateString('en-IN', { weekday: 'long' })}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.itemDescription}>
                          {travelInfo.cleanDescription || <span className="text-muted">No description specified</span>}
                        </div>
                      </td>
                      <td>
                        {proofUrls.length > 0 ? (
                          <div className={styles.proofsList}>
                            {proofUrls.map((url, pIdx) => {
                              const fullUrl = resolveProofUrl(url);
                              const isPdf = url.toLowerCase().endsWith('.pdf');

                              if (isPdf) {
                                return (
                                  <a
                                    key={pIdx}
                                    href={fullUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.pdfPillBtn}
                                    title="Open PDF Document in new tab"
                                  >
                                    <IconFileText size={15} />
                                    <span>PDF {proofUrls.length > 1 ? `#${pIdx + 1}` : ''}</span>
                                    <IconExternalLink size={12} />
                                  </a>
                                );
                              }

                              return (
                                <button
                                  key={pIdx}
                                  type="button"
                                  className={styles.receiptThumbBtn}
                                  onClick={() => {
                                    const allProofs = extractAllProofs(expense);
                                    const matchIdx = allProofs.findIndex((p) => p.url === fullUrl || p.rawUrl === url);
                                    setProofViewer({
                                      open: true,
                                      proofs: allProofs,
                                      index: matchIdx >= 0 ? matchIdx : 0,
                                      title: `${catConfig.label} Receipt (${idx + 1})`,
                                      subtitle: `Claim #${expense.claimNumber} • ${expense.submitter?.name || ''}`,
                                    });
                                  }}
                                  title="Click to preview receipt photo with zoom & rotate"
                                >
                                  <img src={fullUrl} alt="Receipt proof thumbnail" className={styles.thumbImg} />
                                  <div className={styles.thumbHoverOverlay}>
                                    <IconEye size={18} />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <span className={styles.noProofBadge}>
                            <IconPaperclip size={13} />
                            <span>No receipt</span>
                          </span>
                        )}
                      </td>
                      <td className={styles.tableAmount}>
                        <div className={styles.amountStack}>
                          <span className={styles.amountMain}>
                            ₹{item.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </span>
                          {expense.items?.length > 1 && (
                            <span className={styles.amountShare}>{sharePct}% of claim</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={styles.tableFooterRow}>
                  <td colSpan={4} className={styles.tableFooterMeta}>
                    Showing <strong>{filteredItems.length}</strong> {filteredItems.length === 1 ? 'entry' : 'entries'}
                    {' • '}
                    <strong>{filteredReceiptsCount}</strong> {filteredReceiptsCount === 1 ? 'receipt' : 'receipts'} attached
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
                    {filterCategory === 'ALL' && !searchQuery.trim()
                      ? 'Total Claim Amount:'
                      : 'Filtered Subtotal:'}
                  </td>
                  <td className={styles.tableFooterTotal}>
                    ₹{filteredTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        {/* Mobile Responsive Cards (Visible on mobile viewports) */}
        <div className={styles.mobileCardsList}>
          {filteredItems.length === 0 ? (
            <div className={styles.emptyStateContainer}>
              <IconPackage size={36} />
              <div className={styles.emptyStateText}>
                {searchQuery.trim()
                  ? `No items matching "${searchQuery.trim()}".`
                  : 'No items found in this category.'}
              </div>
              <button
                type="button"
                className={styles.emptyStateResetBtn}
                onClick={() => {
                  setFilterCategory('ALL');
                  setSearchQuery('');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const catConfig = CATEGORY_MAP[item.category] || CATEGORY_MAP.OTHERS;
              const travelInfo = parseTravelInfo(item.description);
              const TravelIcon = travelInfo.travelBadge ? travelInfo.travelBadge.icon : null;
              const ActiveAvatarIcon = TravelIcon || catConfig.icon;
              const avatarBg = travelInfo.travelBadge ? travelInfo.travelBadge.bg : `${catConfig.color}15`;
              const avatarColor = travelInfo.travelBadge ? travelInfo.travelBadge.color : catConfig.color;

              const proofUrls = item.receiptUrl
                ? item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean)
                : [];

              return (
                <div
                  key={item.id}
                  className={styles.mobileItemCard}
                  style={{ '--card-accent': catConfig.color }}
                >
                  <div className={styles.mobileItemMain}>
                    <div
                      className={styles.mobileCatIconCircle}
                      style={{ background: avatarBg, color: avatarColor }}
                    >
                      <ActiveAvatarIcon size={20} />
                    </div>

                    <div className={styles.mobileItemDetails}>
                      <div className={styles.mobileItemTopRow}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={styles.mobileItemCatTitle}>{catConfig.label}</span>
                          {travelInfo.travelBadge && (
                            <span
                              className={styles.travelBadgePill}
                              style={{
                                color: travelInfo.travelBadge.color,
                                background: travelInfo.travelBadge.bg,
                                borderColor: travelInfo.travelBadge.border,
                              }}
                            >
                              <TravelIcon size={11} />
                              <span>{travelInfo.travelBadge.label}</span>
                            </span>
                          )}
                        </div>
                        <span className={styles.mobileItemAmount}>
                          ₹{item.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className={styles.mobileItemDesc}>
                        {travelInfo.cleanDescription || 'No description provided'}
                      </div>

                      <div className={styles.mobileItemBottomRow}>
                        <span className={styles.itemDateBadge}>
                          <IconCalendar size={13} />
                          <span>
                            {new Date(item.expenseDate).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </span>

                        {proofUrls.length > 0 ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {proofUrls.map((url, pIdx) => {
                              const fullUrl = resolveProofUrl(url);
                              const isPdf = url.toLowerCase().endsWith('.pdf');
                              if (isPdf) {
                                return (
                                  <a
                                    key={pIdx}
                                    href={fullUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.pdfPillBtn}
                                  >
                                    <IconFileText size={12} /> PDF
                                  </a>
                                );
                              }
                              return (
                                <button
                                  key={pIdx}
                                  type="button"
                                  className={styles.receiptThumbBtn}
                                  onClick={() => {
                                    const allProofs = extractAllProofs(expense);
                                    const matchIdx = allProofs.findIndex((p) => p.url === fullUrl || p.rawUrl === url);
                                    setProofViewer({
                                      open: true,
                                      proofs: allProofs,
                                      index: matchIdx >= 0 ? matchIdx : 0,
                                      title: `${catConfig.label} Receipt`,
                                      subtitle: `Claim #${expense.claimNumber} • ${expense.submitter?.name || ''}`,
                                    });
                                  }}
                                  title="Click to preview receipt photo with zoom & rotate"
                                >
                                  <img src={fullUrl} alt="Thumbnail" className={styles.thumbImg} />
                                  <div className={styles.thumbHoverOverlay}>
                                    <IconEye size={12} />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <span className={styles.noProofBadge}>
                            <IconPaperclip size={11} /> None
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* --- Approvals & Audit Trail History --- */}
      {expense.approvals?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitle}>
              <span>Approval & Audit Trail</span>
            </div>
          </div>

          {expense.approvals.map((a) => (
            <div key={a.id} className={styles.approvalHistoryCard}>
              <div className={styles.approvalHistoryTop}>
                <div className={styles.approverInfo}>
                  <div className={styles.approverAvatar}>
                    {a.approver?.name?.charAt(0)?.toUpperCase() || 'A'}
                  </div>
                  <div>
                    <div className={styles.approverName}>{a.approver?.name || 'Reviewer'}</div>
                    <div className={styles.approverEmail}>{a.approver?.email}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {a.actionDate && (
                    <span className="text-xs text-muted">
                      {new Date(a.actionDate).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                  <span className={`badge badge-${a.action.toLowerCase()}`}>{a.action}</span>
                </div>
              </div>

              {a.comments && (
                <div className={styles.approvalCommentBubble}>
                  <strong>Reviewer Remarks:</strong> &ldquo;{a.comments}&rdquo;
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* --- Submitter Actions (When status is DRAFT) --- */}
      {expense.status === 'DRAFT' && user?.id === expense.submittedBy && (
        <div className={styles.submitterActionBar}>
          <div>
            <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>Draft Claim Actions</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Once you submit this claim, it will be automatically dispatched to your Team Lead for review.
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              className="btn btn-outline"
              onClick={() => router.push(`/expenses/new?edit=${expense.id}`)}
              disabled={actionLoading}
              style={{ color: 'var(--primary)', borderColor: 'var(--primary)' }}
            >
              <IconFileText size={15} /> Edit Draft
            </button>

            <button
              className="btn btn-outline"
              onClick={handleDeleteDraft}
              disabled={actionLoading}
              style={{ color: 'var(--accent-rose)', borderColor: 'var(--accent-rose)' }}
            >
              <IconTrash size={15} /> Delete Draft
            </button>

            <button
              className="btn btn-success btn-lg"
              onClick={handleSubmitDraft}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <>
                  <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></span>
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <IconCheckCircle size={16} /> Submit for Lead Approval
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* --- Sticky Mobile Action Bar (Appears on mobile devices) --- */}
      {pendingApprovalRecord && (
        <div className={styles.stickyMobileBar}>
          <button
            className={styles.rejectBtn}
            onClick={() => {
              setReviewComment('');
              setReviewModal({ open: true, type: 'REJECT', approvalId: pendingApprovalRecord.id });
            }}
            disabled={actionLoading}
            style={{ flex: 1 }}
          >
            <IconXCircle size={16} /> Reject
          </button>
          <button
            className={styles.approveBtn}
            onClick={() => {
              setReviewComment('Approved');
              setReviewModal({ open: true, type: 'APPROVE', approvalId: pendingApprovalRecord.id });
            }}
            disabled={actionLoading}
            style={{ flex: 1.4 }}
          >
            <IconCheckCircle size={16} /> Approve Claim
          </button>
        </div>
      )}

      {expense.status === 'DRAFT' && user?.id === expense.submittedBy && (
        <div className={styles.stickyMobileBar}>
          <button
            className="btn btn-outline"
            onClick={() => router.push(`/expenses/new?edit=${expense.id}`)}
            disabled={actionLoading}
            style={{ color: 'var(--primary)', borderColor: 'var(--primary)', flex: 1 }}
          >
            <IconFileText size={14} /> Edit
          </button>
          <button
            className="btn btn-outline"
            onClick={handleDeleteDraft}
            disabled={actionLoading}
            style={{ color: 'var(--accent-rose)', borderColor: 'var(--accent-rose)', flex: 1 }}
          >
            <IconTrash size={14} /> Delete
          </button>
          <button
            className="btn btn-success"
            onClick={handleSubmitDraft}
            disabled={actionLoading}
            style={{ flex: 1.6 }}
          >
            {actionLoading ? (
              <span className="spinner" style={{ width: 14, height: 14 }}></span>
            ) : (
              <IconCheckCircle size={16} />
            )}
            <span>Submit Claim</span>
          </button>
        </div>
      )}

      {/* --- Official Print Voucher Signatures (Visible ONLY in print) --- */}
      <div className={styles.printSignatures}>
        <div className={styles.signBox}>
          <div>Submitted By</div>
          <div style={{ marginTop: 4, fontWeight: 500, fontSize: '9pt' }}>
            {expense.submitter?.name || 'Claimant'}
          </div>
        </div>

        <div className={styles.signBox}>
          <div>Authorized Approver Signature</div>
          <div style={{ marginTop: 4, fontWeight: 500, fontSize: '9pt' }}>
            {expense.approvals?.[0]?.approver?.name || 'Designated Authority'}
          </div>
        </div>
      </div>

      {/* --- Best-in-Class Proof Lightbox & Document Viewer --- */}
      <ProofViewerModal
        isOpen={proofViewer.open}
        onClose={() => setProofViewer({ open: false, proofs: [], index: 0, title: '', subtitle: '' })}
        proofs={proofViewer.proofs}
        initialIndex={proofViewer.index}
        title={proofViewer.title}
        subtitle={proofViewer.subtitle}
      />

      {/* --- Approver Comment / Reason Prompt Modal --- */}
      {reviewModal.open && (
        <div className={styles.modalBackdrop} onClick={() => setReviewModal({ open: false, type: 'APPROVE', approvalId: null })}>
          <div className={styles.promptModalCard} onClick={(e) => e.stopPropagation()}>
            <div className={styles.promptTitle}>
              {reviewModal.type === 'APPROVE' ? 'Approve Expense Claim' : 'Reject Expense Claim'}
            </div>
            <div className={styles.promptSub}>
              {reviewModal.type === 'APPROVE'
                ? 'Add an optional remark or note before approving this reimbursement request.'
                : 'Please specify the exact reason for rejecting this claim so the employee can revise it.'}
            </div>

            <textarea
              className={styles.promptTextarea}
              placeholder={
                reviewModal.type === 'APPROVE'
                  ? 'e.g., Verified fuel bills and hotel tariff. Approved for payment.'
                  : 'e.g., Missing bill receipt for travel on 14th Oct. Please re-attach and re-submit.'
              }
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              autoFocus
            />

            <div className={styles.promptBtns}>
              <button
                className="btn btn-outline"
                onClick={() => setReviewModal({ open: false, type: 'APPROVE', approvalId: null })}
                disabled={actionLoading}
              >
                Cancel
              </button>

              {reviewModal.type === 'APPROVE' ? (
                <button
                  className="btn btn-success"
                  onClick={handleApproveAction}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Approving...' : 'Confirm Approval'}
                </button>
              ) : (
                <button
                  className="btn btn-danger"
                  onClick={handleRejectAction}
                  disabled={actionLoading}
                  style={{ background: 'var(--accent-rose)', color: 'white', borderColor: 'var(--accent-rose)' }}
                >
                  {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
