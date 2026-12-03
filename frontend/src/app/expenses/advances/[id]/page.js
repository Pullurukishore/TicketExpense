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
  IconPrinter,
  IconCopy,
  IconRefreshCw,
  IconMapPin,
  IconCalendar,
  IconBuilding,
  IconFileText,
  IconUsers,
  IconAlertTriangle,
  IconAdvances,
  IconRupee,
  IconTrendingUp,
} from '@/components/icons';

const STATUS_CONFIG = {
  DRAFT: {
    label: 'Draft',
    icon: IconClock,
    color: '#475569',
    lightBg: '#f8fafc',
    border: '#cbd5e1',
  },
  PENDING: {
    label: 'Pending Approval',
    icon: IconClock,
    color: '#d97706',
    lightBg: '#fffcf5',
    border: '#fde68a',
  },
  APPROVED: {
    label: 'Approved',
    icon: IconCheckCircle,
    color: '#059669',
    lightBg: '#f0fdf4',
    border: '#a7f3d0',
  },
  REJECTED: {
    label: 'Rejected',
    icon: IconXCircle,
    color: '#e11d48',
    lightBg: '#fff1f2',
    border: '#fecdd3',
  },
  PAID: {
    label: 'Disbursed / Paid',
    icon: IconCheckCircle,
    color: '#0284c7',
    lightBg: '#f0f9ff',
    border: '#bae6fd',
  },
};

export default function AdvanceDetailPage({ params }) {
  const { id } = use(params);
  const { user } = useAuth();
  const router = useRouter();

  const [advance, setAdvance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [reviewModal, setReviewModal] = useState({ open: false, type: 'APPROVE', approvalId: null });
  const [reviewComment, setReviewComment] = useState('');
  const [error, setError] = useState('');

  const isApproverRole = user?.role === 'ADMIN' || user?.role === 'LEAD';

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(isApproverRole ? '/expenses/approvals' : '/expenses/advances');
    }
  };

  useEffect(() => {
    fetchAdvance();
  }, [id]);

  const fetchAdvance = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/advances/${id}`);
      setAdvance(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load advance details.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyId = () => {
    if (!advance?.advanceNumber) return;
    navigator.clipboard.writeText(advance.advanceNumber);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const handleSubmitDraft = async () => {
    setActionLoading(true);
    try {
      await api.post(`/advances/${id}/submit`);
      fetchAdvance();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to submit advance request.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    setActionLoading(true);
    try {
      await api.delete(`/advances/${id}`);
      router.push('/expenses/advances');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete');
    } finally {
      setActionLoading(false);
      setDeleteModal(false);
    }
  };

  // Review approval/rejection handler
  const handleReviewDecision = async () => {
    if (!reviewModal.approvalId) return;

    if (reviewModal.type === 'REJECT' && !reviewComment.trim()) {
      alert('Please provide a reason when rejecting an advance request.');
      return;
    }

    setActionLoading(true);
    try {
      const endpoint = reviewModal.type === 'APPROVE' ? 'approve' : 'reject';
      await api.post(`/expense-approvals/advances/${advance?.id || id}/${endpoint}`, {
        comments: reviewComment.trim() || (reviewModal.type === 'APPROVE' ? 'Approved' : undefined),
      });

      setReviewModal({ open: false, type: 'APPROVE', approvalId: null });
      setReviewComment('');
      fetchAdvance();
    } catch (err) {
      alert(err.response?.data?.error || `Failed to ${reviewModal.type.toLowerCase()} request.`);
    } finally {
      setActionLoading(false);
    }
  };

  // Check if current user can approve/reject this advance
  const pendingApprovalRecord = useMemo(() => {
    if (!advance?.approvals || advance.status !== 'PENDING') return null;
    return advance.approvals.find(
      (a) => a.action === 'PENDING' && (a.approverId === user?.id || user?.role === 'ADMIN')
    );
  }, [advance, user]);

  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: '60vh' }}>
        <div className="spinner spinner-lg" />
      </div>
    );
  }

  if (error || !advance) {
    return (
      <div className="page-container animate-in">
        <div className="alert alert-error" style={{ margin: '40px auto', maxWidth: 600 }}>
          <IconAlertTriangle size={20} />
          <span>{error || 'Advance request not found or you do not have permission to view it.'}</span>
        </div>
        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <button className="btn btn-outline" onClick={handleBack}>
            <IconArrowLeft size={16} /> Return to Advances
          </button>
        </div>
      </div>
    );
  }

  const currentStatusConfig = STATUS_CONFIG[advance.status] || STATUS_CONFIG.PENDING;
  const StatusIcon = currentStatusConfig.icon;

  const isOwner = advance.requestedBy === user?.id;
  const isDraft = advance.status === 'DRAFT';
  const isPending = advance.status === 'PENDING';
  const isApproved = advance.status === 'APPROVED';
  const isRejected = advance.status === 'REJECTED';
  const isPaid = advance.status === 'PAID';

  return (
    <div className={`animate-in ${styles.container}`}>
      {/* Official Print Header (Visible ONLY during printing) */}
      <div className={styles.printHeader}>
        <div className={styles.printLogoText}>KARDEX ADVANCE REQUISITION VOUCHER</div>
        <div className={styles.printSubText}>Official Employee Cash Advance & Audit Record</div>
      </div>

      {/* --- Top Navigation & Quick Actions Bar --- */}
      <div className={styles.topBar}>
        <div className={styles.navLeft}>
          <button className={styles.backBtn} onClick={handleBack}>
            <IconArrowLeft size={15} /> {isApproverRole ? 'Back to Approvals' : 'Back to Advances'}
          </button>
          <div className={styles.breadcrumb}>
            <span
              className={styles.breadcrumbLink}
              onClick={() => router.push(isApproverRole ? '/expenses/approvals' : '/expenses/advances')}
            >
              {isApproverRole ? 'Approvals' : 'Advances'}
            </span>
            <span>/</span>
            <span className={styles.breadcrumbCurrent}>{advance.advanceNumber}</span>
          </div>
        </div>

        <div className={styles.topActions}>
          {copySuccess ? (
            <span className={styles.copyToast}>
              <IconCheckCircle size={14} /> ID Copied!
            </span>
          ) : (
            <button className={styles.actionBtn} onClick={handleCopyId} title="Copy Advance Number">
              <IconCopy size={15} /> Copy ID
            </button>
          )}

          <button className={styles.actionBtn} onClick={() => window.print()} title="Print Advance Voucher">
            <IconPrinter size={15} /> Print Voucher
          </button>

          <button className={styles.actionBtn} onClick={fetchAdvance} title="Refresh details">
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
              {advance.advanceNumber}
            </span>
            <span className={styles.typeBadge}>Advance</span>
            <span
              className={styles.statusPill}
              style={{
                color: currentStatusConfig.color,
                background: currentStatusConfig.lightBg,
                borderColor: currentStatusConfig.border,
              }}
            >
              <span className={styles.statusPulse} style={{ background: currentStatusConfig.color }} />
              <StatusIcon size={13} /> {currentStatusConfig.label}
            </span>
          </div>

          <h2 className={styles.heroPurpose}>
            {advance.purpose || 'General Cash Advance Request'}
          </h2>

          <div className={styles.heroMetaStrip}>
            <span className={styles.heroMetaItem}>
              <IconCalendar size={13} />
              <span>
                Required Date: <strong>{new Date(advance.requestedDate).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}</strong>
              </span>
            </span>

            {advance.customer && (
              <span className={styles.heroMetaItem}>
                <IconBuilding size={13} />
                <span>Customer: <strong>{advance.customer}</strong></span>
              </span>
            )}

            {advance.location && (
              <span className={styles.heroMetaItem}>
                <IconMapPin size={13} />
                <span>Site: {advance.location}</span>
              </span>
            )}

            {advance.ticketNo && (
              <span className={styles.heroMetaItem}>
                <IconFileText size={13} />
                <span>Ticket: <strong>{advance.ticketNo}</strong></span>
              </span>
            )}

            {advance.requester?.name && (
              <span className={styles.heroMetaItem}>
                <IconUsers size={13} />
                <span>Requester: <strong>{advance.requester.name}</strong></span>
              </span>
            )}
          </div>
        </div>

        <div className={styles.heroRight}>
          <div className={styles.heroAmountBlock}>
            <span className={styles.heroAmountLabel}>Requested Advance Amount</span>
            <span className={styles.heroAmountValue}>
              ₹{parseFloat(advance.amount || 0).toLocaleString('en-IN', {
                maximumFractionDigits: 2,
              })}
            </span>
          </div>

          {/* Lead/Admin Inline Actions */}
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
                <IconCheckCircle size={14} /> Approve Advance
              </button>
            </div>
          )}

          {/* Owner Draft Actions */}
          {isDraft && isOwner && (
            <div className={styles.heroActionsRow}>
              <button
                className={styles.deleteDraftBtn}
                onClick={() => setDeleteModal(true)}
                disabled={actionLoading}
              >
                <IconTrash size={14} /> Delete Draft
              </button>
              <button
                className={styles.submitDraftBtn}
                onClick={handleSubmitDraft}
                disabled={actionLoading}
              >
                <IconCheckCircle size={14} /> Submit for Approval
              </button>
            </div>
          )}
        </div>
      </div>

      {/* --- Lifecycle Progress Tracker --- */}
      <div className={styles.stepperCard}>
        <div className={styles.stepperTitle}>
          <span>Advance Lifecycle Progress</span>
          <span>Status: {advance.status}</span>
        </div>

        <div className={styles.desktopStepper}>
          <div className={styles.stepperTrack}>
            {/* Step 1: Created */}
            <div className={styles.stepItem}>
              <div className={`${styles.stepDot} ${styles.stepDotDone}`}>
                <IconCheckCircle size={14} />
              </div>
              <div className={styles.stepLabel}>Created</div>
              <div className={styles.stepSub}>
                {new Date(advance.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </div>
            </div>

            {/* Connector 1 */}
            <div
              className={`${styles.stepConnector} ${!isDraft ? styles.stepConnectorDone : ''}`}
              style={{ left: '12.5%', width: '25%' }}
            />

            {/* Step 2: Submitted */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${
                  !isDraft ? styles.stepDotDone : isDraft ? styles.stepDotActive : ''
                }`}
              >
                {!isDraft ? <IconCheckCircle size={14} /> : 2}
              </div>
              <div className={styles.stepLabel}>Submitted</div>
              <div className={styles.stepSub}>
                {advance.submittedAt
                  ? new Date(advance.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                  : isDraft
                  ? 'Draft in progress'
                  : 'Pending'}
              </div>
            </div>

            {/* Connector 2 */}
            <div
              className={`${styles.stepConnector} ${
                isApproved || isPaid
                  ? styles.stepConnectorDone
                  : isPending
                  ? styles.stepConnectorCurrent
                  : ''
              }`}
              style={{ left: '37.5%', width: '25%' }}
            />

            {/* Step 3: Review & Approval */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${
                  isApproved || isPaid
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
              className={`${styles.stepConnector} ${isPaid ? styles.stepConnectorDone : ''}`}
              style={{ left: '62.5%', width: '25%' }}
            />

            {/* Step 4: Disbursed / Settled */}
            <div className={styles.stepItem}>
              <div
                className={`${styles.stepDot} ${isPaid ? styles.stepDotDone : ''}`}
              >
                {isPaid ? <IconCheckCircle size={14} /> : 4}
              </div>
              <div className={styles.stepLabel}>Disbursement</div>
              <div className={styles.stepSub}>
                {isPaid ? 'Cash Disbursed' : 'Pending finance'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* --- Main 2-Column Layout Grid --- */}
      <div className={styles.mainLayoutGrid}>
        {/* Main Content Column */}
        <div className={styles.contentColumn}>
          {/* Card 1: Site & Request Allocation */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>
                  <IconBuilding size={16} /> Site & Request Allocation
                </h3>
                <p className={styles.cardSubtitle}>
                  Associated customer, installation site, and service ticket context
                </p>
              </div>
            </div>

            <div className={styles.detailGrid}>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Customer / Client</span>
                <span className={advance.customer ? styles.detailValue : styles.detailValueMuted}>
                  {advance.customer || 'Not specified'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Plant / Site Location</span>
                <span className={advance.location ? styles.detailValue : styles.detailValueMuted}>
                  {advance.location || 'Not specified'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Service Ticket No</span>
                <span className={advance.ticketNo ? styles.detailValue : styles.detailValueMuted}>
                  {advance.ticketNo || 'Not specified'}
                </span>
              </div>

              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>Required By Date</span>
                <span className={styles.detailValue}>
                  {new Date(advance.requestedDate).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Advance Justification & Notes */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>
                  <IconFileText size={16} /> Advance Purpose & Notes
                </h3>
                <p className={styles.cardSubtitle}>
                  Detailed justification for approval sign-off
                </p>
              </div>
            </div>

            <div style={{ marginBottom: advance.notes ? 16 : 0 }}>
              <div className={styles.detailLabel} style={{ marginBottom: 6 }}>
                Primary Purpose
              </div>
              <div className={styles.justificationBox}>
                {advance.purpose || 'No detailed purpose recorded.'}
              </div>
            </div>

            {advance.notes && (
              <div>
                <div className={styles.detailLabel} style={{ marginBottom: 6 }}>
                  Additional Remarks / Instructions
                </div>
                <div className={styles.justificationBox} style={{ background: '#ffffff' }}>
                  {advance.notes}
                </div>
              </div>
            )}
          </div>

          {/* Card 3: Approvals & Audit Trail Timeline */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>
                  <IconCheckCircle size={16} /> Approvals & Audit Trail
                </h3>
                <p className={styles.cardSubtitle}>
                  Verification history and review comments
                </p>
              </div>
            </div>

            {advance.approvals && advance.approvals.length > 0 ? (
              <div className={styles.timelineList}>
                {advance.approvals.map((appr) => {
                  const isApprDone = appr.action === 'APPROVED';
                  const isApprReject = appr.action === 'REJECTED';

                  return (
                    <div key={appr.id} className={styles.timelineItem}>
                      <div
                        className={`${styles.timelineIcon} ${
                          isApprDone ? styles.timelineIconDone : isApprReject ? styles.timelineIconReject : ''
                        }`}
                      >
                        {isApprDone ? (
                          <IconCheckCircle size={14} />
                        ) : isApprReject ? (
                          <IconXCircle size={14} />
                        ) : (
                          <IconClock size={14} />
                        )}
                      </div>

                      <div className={styles.timelineContent}>
                        <div className={styles.timelineHeader}>
                          <span className={styles.timelineTitle}>
                            {appr.approver?.name || 'Reviewer'} ({appr.action})
                          </span>
                          <span className={styles.timelineTime}>
                            {appr.actionDate
                              ? new Date(appr.actionDate).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : 'Pending'}
                          </span>
                        </div>

                        {appr.comments && (
                          <div className={styles.timelineComment}>
                            "{appr.comments}"
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ color: '#94a3b8', fontSize: '0.82rem', padding: '8px 0' }}>
                No approval records generated yet. Request must be submitted first.
              </div>
            )}
          </div>
        </div>

        {/* Sidebar Summary Column */}
        <div className={styles.sidebarColumn}>
          {/* Financial Breakdown Card */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>
                  <IconRupee size={16} /> Financial Summary
                </h3>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>Requested Advance</span>
                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
                  ₹{parseFloat(advance.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>Current Status</span>
                <span
                  className={styles.statusPill}
                  style={{
                    color: currentStatusConfig.color,
                    background: currentStatusConfig.lightBg,
                    borderColor: currentStatusConfig.border,
                  }}
                >
                  <StatusIcon size={12} /> {currentStatusConfig.label}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
                <span style={{ fontSize: '0.82rem', color: '#64748b' }}>Settlement</span>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: advance.settledClaimId ? '#059669' : '#d97706' }}>
                  {advance.settledClaimId ? `Linked to Claim #${advance.settledClaimId}` : 'Unsettled'}
                </span>
              </div>
            </div>
          </div>

          {/* Requester Profile Card */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>
                  <IconUsers size={16} /> Requester Details
                </h3>
              </div>
            </div>

            <div className={styles.profileCardHeader}>
              <div className={styles.profileAvatar}>
                {advance.requester?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className={styles.profileInfo}>
                <div className={styles.profileName}>{advance.requester?.name || 'Unknown'}</div>
                <div className={styles.profileRole}>{advance.requester?.role?.replace('_', ' ') || 'SERVICE PERSON'}</div>
              </div>
            </div>

            <div className={styles.profileDetailsRow}>
              {advance.requester?.email && (
                <div className={styles.profileDetailItem}>
                  <span>Email:</span>
                  <strong>{advance.requester.email}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Quick Actions Card */}
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h3 className={styles.cardTitle}>Actions</h3>
              </div>
            </div>

            <button className={styles.sidebarActionBtn} onClick={() => window.print()}>
              <IconPrinter size={15} /> Print Requisition Voucher
            </button>
            <button className={styles.sidebarActionBtn} onClick={handleCopyId}>
              <IconCopy size={15} /> Copy Advance ID
            </button>
            <button className={styles.sidebarActionBtn} onClick={handleBack}>
              <IconArrowLeft size={15} /> Back to Advances List
            </button>
          </div>
        </div>
      </div>

      {/* Review Modal (Approve / Reject) */}
      {reviewModal.open && (
        <div className={styles.modalOverlay} onClick={() => setReviewModal({ open: false, type: 'APPROVE', approvalId: null })}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h3>
              {reviewModal.type === 'APPROVE' ? 'Approve Advance Request' : 'Reject Advance Request'}
            </h3>
            <p>
              {reviewModal.type === 'APPROVE'
                ? `You are about to approve advance request ${advance.advanceNumber} for ₹${advance.amount?.toLocaleString('en-IN')}.`
                : `You are about to reject advance request ${advance.advanceNumber}. Please provide a reason below.`}
            </p>

            <textarea
              className={styles.modalTextarea}
              placeholder={reviewModal.type === 'APPROVE' ? 'Optional approval comments...' : 'Reason for rejection (required)...'}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              rows={3}
              autoFocus
            />

            <div className={styles.modalActions}>
              <button
                className="btn btn-ghost"
                onClick={() => setReviewModal({ open: false, type: 'APPROVE', approvalId: null })}
                disabled={actionLoading}
              >
                Cancel
              </button>

              {reviewModal.type === 'APPROVE' ? (
                <button
                  className={styles.approveConfirmBtn}
                  onClick={handleReviewDecision}
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Approving...' : 'Confirm Approval'}
                </button>
              ) : (
                <button
                  className={styles.rejectConfirmBtn}
                  onClick={handleReviewDecision}
                  disabled={actionLoading || !reviewComment.trim()}
                >
                  {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModal && (
        <div className={styles.modalOverlay} onClick={() => setDeleteModal(false)}>
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h3>Delete Draft Advance?</h3>
            <p>
              Are you sure you want to delete this draft advance request ({advance.advanceNumber})? This action cannot be undone.
            </p>
            <div className={styles.modalActions}>
              <button className="btn btn-ghost" onClick={() => setDeleteModal(false)} disabled={actionLoading}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={handleDelete} disabled={actionLoading}>
                {actionLoading ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
