'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconBuilding, IconWallet, IconFileText, IconCar, IconPackage,
  IconArrowRight, IconPlus, IconRefreshCw, IconClock, IconCheckCircle,
  IconAlertTriangle, IconDownload, IconUsers, IconChevronRight, IconAdvances
} from '@/components/icons';

export default function DashboardPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [hoveredCategory, setHoveredCategory] = useState(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const res = await api.get('/expense-reports/dashboard');
      setStats(res.data);
    } catch (err) {
      console.error('Dashboard error:', err);
      setError('Unable to load dashboard data. Please verify your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const formattedDate = useMemo(() => {
    return new Date().toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }, []);

  // 100% Real User Information & Roles
  const displayName = user?.name ? user.name.split(' ')[0] : 'User';
  const role = user?.role || 'SERVICE_PERSON';
  const isLead = role === 'LEAD' || role === 'ZONE_MANAGER' || role === 'ZONE_USER';
  const isAdmin = role === 'ADMIN';
  const isServicePerson = role === 'SERVICE_PERSON';

  const roleBadgeText = isAdmin
    ? 'System Administrator'
    : isLead
    ? 'Zone Approver / Lead'
    : 'Field Executive';

  const roleDescription = isAdmin
    ? 'Complete organizational expense activity and cash advance metrics'
    : isLead
    ? 'Review and manage incoming team expense claims and advance requests'
    : 'Track your site expense claims, cash advances, and reimbursement balance';

  // 100% Real Claims Counts from Database
  const totalClaims = stats?.totalClaims ?? 0;
  const pendingClaims = stats?.pendingClaims ?? 0;
  const approvedClaims = stats?.approvedClaims ?? 0;
  const rejectedClaims = stats?.rejectedClaims ?? 0;
  const totalSpentNum = stats?.totalSpent || 0;
  const totalAmountFormatted = `₹${Number(totalSpentNum).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  // Real Advance Metrics
  const totalAdvances = stats?.totalAdvances ?? 0;
  const pendingAdvances = stats?.pendingAdvances ?? 0;
  const approvedAdvances = stats?.approvedAdvances ?? 0;
  const settledAdvances = stats?.settledAdvances ?? 0;
  const rejectedAdvances = stats?.rejectedAdvances ?? 0;
  const totalAdvanceReceived = stats?.totalAdvanceReceived || stats?.totalAdvanceDisbursed || 0;
  const activeAdvanceBalance = stats?.activeAdvanceBalance || stats?.activeAdvanceOutstanding || stats?.teamActiveAdvanceTotal || 0;
  const settledAdvanceAmount = stats?.settledAdvanceAmount || 0;
  const pendingAdvanceAmount = stats?.pendingAdvanceAmount || 0;
  const netBalance = stats?.netBalance !== undefined ? stats.netBalance : (totalSpentNum - totalAdvanceReceived);

  // 100% Real Category Breakdown
  const catDA = stats?.byCategory?.DA || 0;
  const catTravel = (stats?.byCategory?.TRAVELLING || stats?.byCategory?.TRAVEL) || 0;
  const catRooms = stats?.byCategory?.ROOMS || 0;
  const catOthers = stats?.byCategory?.OTHERS || 0;
  const totalCategorized = catDA + catTravel + catRooms + catOthers;

  const maxCategoryVal = Math.max(catDA, catTravel, catRooms, catOthers, 100);
  const step = Math.ceil(maxCategoryVal / 4);
  const yAxisTicks = [step * 4, step * 3, step * 2, step, 0];

  const categoryData = [
    {
      id: 'DA',
      label: 'DA',
      fullName: 'Daily Allowance',
      value: catDA,
      colorClass: styles.barBlue,
      dotClass: styles.dotBlue,
      pct: totalCategorized > 0 ? Math.round((catDA / totalCategorized) * 100) : 0,
    },
    {
      id: 'TRAVEL',
      label: 'Travel',
      fullName: 'Travelling & Mileage',
      value: catTravel,
      colorClass: styles.barAmber,
      dotClass: styles.dotAmber,
      pct: totalCategorized > 0 ? Math.round((catTravel / totalCategorized) * 100) : 0,
    },
    {
      id: 'ROOMS',
      label: 'Rooms',
      fullName: 'Accommodations & Rooms',
      value: catRooms,
      colorClass: styles.barGreen,
      dotClass: styles.dotGreen,
      pct: totalCategorized > 0 ? Math.round((catRooms / totalCategorized) * 100) : 0,
    },
    {
      id: 'OTHERS',
      label: 'Others',
      fullName: 'Miscellaneous & Other',
      value: catOthers,
      colorClass: styles.barSlate,
      dotClass: styles.dotSlate,
      pct: totalCategorized > 0 ? Math.round((catOthers / totalCategorized) * 100) : 0,
    },
  ];

  const hasAnyCategoryData = totalCategorized > 0;

  // Real Recent Activity from Database (Unified Claims + Advances)
  const recentExpenses = stats?.recentExpenses || [];
  const recentAdvances = stats?.recentAdvances || [];

  const allActivities = useMemo(() => {
    const list = [];
    recentExpenses.forEach((exp) => {
      list.push({
        ...exp,
        feedType: 'CLAIM',
        timestamp: new Date(exp.claimDate || exp.createdAt || Date.now()).getTime(),
      });
    });
    recentAdvances.forEach((adv) => {
      list.push({
        ...adv,
        feedType: 'ADVANCE',
        timestamp: new Date(adv.requestedDate || adv.createdAt || Date.now()).getTime(),
      });
    });
    return list.sort((a, b) => b.timestamp - a.timestamp);
  }, [recentExpenses, recentAdvances]);

  const filteredActivities = useMemo(() => {
    if (activeFilter === 'ALL') return allActivities;
    if (activeFilter === 'CLAIMS') return allActivities.filter((item) => item.feedType === 'CLAIM');
    if (activeFilter === 'ADVANCES') return allActivities.filter((item) => item.feedType === 'ADVANCE');
    if (activeFilter === 'PENDING') return allActivities.filter((item) => (item.status || 'PENDING').toUpperCase() === 'PENDING');
    return allActivities.filter((item) => (item.status || 'PENDING').toUpperCase() === activeFilter);
  }, [allActivities, activeFilter]);

  const getCategoryIcon = (category) => {
    switch (category?.toUpperCase()) {
      case 'TRAVELLING':
      case 'TRAVEL':
        return <IconCar size={18} />;
      case 'ROOMS':
        return <IconBuilding size={18} />;
      case 'DA':
        return <IconWallet size={18} />;
      default:
        return <IconPackage size={18} />;
    }
  };

  // Zero-CLS Skeleton Loading Layout
  if (loading) {
    return (
      <div className={styles.dashboardContainer}>
        {/* Header Skeleton */}
        <div className={styles.skeletonHeader}>
          <div>
            <div className={`${styles.skeletonPulse} ${styles.skGreeting}`} />
            <div className={`${styles.skeletonPulse} ${styles.skSub}`} />
          </div>
          <div className={styles.skActions}>
            <div className={`${styles.skeletonPulse} ${styles.skBtn}`} />
            <div className={`${styles.skeletonPulse} ${styles.skBtn}`} />
          </div>
        </div>

        {/* 4 Stat Cards Skeleton */}
        <div className={styles.statsGrid}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={`${styles.statCardSkeleton} ${styles.skeletonPulse}`}>
              <div className={styles.skTop} />
              <div className={styles.skNum} />
              <div className={styles.skFoot} />
            </div>
          ))}
        </div>

        {/* 2-Column Content Skeleton */}
        <div className={styles.contentGrid}>
          <div className={`${styles.panelCardSkeleton} ${styles.skeletonPulse}`} />
          <div className={`${styles.panelCardSkeleton} ${styles.skeletonPulse}`} />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.dashboardContainer}>
      {/* Executive Command Header */}
      <div className={styles.commandHeader}>
        <div className={styles.headerContextLeft}>
          <div className={styles.contextMetaRow}>
            <span className={styles.roleBadge}>{roleBadgeText}</span>
            <span className={styles.dateMeta}>{formattedDate}</span>
            <span className={styles.liveIndicator}>
              <span className={styles.livePulseDot} />
              Live Sync
            </span>
          </div>
          <h1 className={styles.greetingTitle}>
            {getGreeting()}, <span className={styles.greetingName}>{displayName}</span>!
          </h1>
          <p className={styles.greetingSubtitle}>{roleDescription}</p>
        </div>

        {/* Header Actions */}
        <div className={styles.headerActionsRight}>
          <button
            className={`${styles.refreshBtn} ${refreshing ? styles.refreshSpinning : ''}`}
            onClick={() => fetchStats(true)}
            aria-label="Refresh dashboard data"
            title="Refresh dashboard data"
            disabled={refreshing}
          >
            <IconRefreshCw size={15} />
            <span className={styles.refreshText}>Sync</span>
          </button>
        </div>
      </div>

      {/* Actionable Priority Banner for Lead / Admin */}
      {(isLead || isAdmin) && (pendingClaims > 0 || pendingAdvances > 0) && (
        <div className={styles.priorityBanner}>
          <div className={styles.bannerLeft}>
            <span className={styles.bannerIconPulse}>⚡</span>
            <div>
              <strong className={styles.bannerTitle}>Action Required:</strong>
              <span className={styles.bannerText}>
                {' '}{isAdmin ? 'There are ' : 'You have '}
                <strong>{pendingClaims}</strong> pending claim{pendingClaims !== 1 ? 's' : ''}
                {pendingAdvances > 0 && (
                  <> and <strong>{pendingAdvances}</strong> pending advance request{pendingAdvances !== 1 ? 's' : ''}</>
                )} awaiting {isAdmin ? 'review & approval' : 'your approval'}.
              </span>
            </div>
          </div>
          <button
            className={styles.bannerActionBtn}
            onClick={() => router.push('/expenses/approvals')}
          >
            Review Pending Approvals <IconChevronRight size={14} />
          </button>
        </div>
      )}


      {/* Pending Advance Request Banner for Service Person */}
      {isServicePerson && pendingAdvances > 0 && (
        <div className={styles.priorityBannerAmber}>
          <div className={styles.bannerLeft}>
            <span className={styles.bannerIconAlert}>⏳</span>
            <div>
              <strong className={styles.bannerTitle}>Advance Request Under Review:</strong>
              <span className={styles.bannerText}>
                {' '}You have <strong>{pendingAdvances}</strong> cash advance request{pendingAdvances > 1 ? 's' : ''} (₹{Number(pendingAdvanceAmount).toLocaleString('en-IN')}) awaiting team lead approval.
              </span>
            </div>
          </div>
          <button
            className={styles.bannerActionBtnAmber}
            onClick={() => router.push('/expenses/advances')}
          >
            View Advance Requests <IconChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Rejected Advance Request Banner for Service Person */}
      {isServicePerson && rejectedAdvances > 0 && (
        <div className={styles.priorityBannerRose}>
          <div className={styles.bannerLeft}>
            <span className={styles.bannerIconAlert}>⚠️</span>
            <div>
              <strong className={styles.bannerTitle}>Advance Request Rejected:</strong>
              <span className={styles.bannerText}>
                {' '}You have <strong>{rejectedAdvances}</strong> rejected advance request{rejectedAdvances > 1 ? 's' : ''} that may require review.
              </span>
            </div>
          </div>
          <button
            className={styles.bannerActionBtnRose}
            onClick={() => router.push('/expenses/advances')}
          >
            Review Advances <IconChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Rejected Claim Banner for Service Person */}
      {isServicePerson && rejectedClaims > 0 && (
        <div className={styles.priorityBannerRose}>
          <div className={styles.bannerLeft}>
            <span className={styles.bannerIconAlert}>⚠️</span>
            <div>
              <strong className={styles.bannerTitle}>Claim Revision Needed:</strong>
              <span className={styles.bannerText}>
                {' '}You have <strong>{rejectedClaims}</strong> rejected claim{rejectedClaims > 1 ? 's' : ''} that may require resubmission.
              </span>
            </div>
          </div>
          <button
            className={styles.bannerActionBtnRose}
            onClick={() => router.push('/expenses/claims')}
          >
            View Claims <IconChevronRight size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className={styles.errorAlert}>
          <IconAlertTriangle size={18} />
          <span>{error}</span>
          <button className={styles.retryBtn} onClick={() => fetchStats()}>Retry</button>
        </div>
      )}

      {/* 4 FinTech KPI Stat Cards */}
      <div className={styles.statsGrid}>
        {/* Card 1: Total Claims */}
        <div
          className={`${styles.statCard} ${styles.cardBlue}`}
          onClick={() => router.push(isServicePerson ? '/expenses/claims' : '/expenses/reports')}
          role="button"
          tabIndex={0}
          title="Click to view all claims"
          onKeyDown={(e) => e.key === 'Enter' && router.push(isServicePerson ? '/expenses/claims' : '/expenses/reports')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>{isLead ? 'Team Claims' : isAdmin ? 'Total Claims' : 'My Claims'}</span>
            <div className={styles.microIconBadge}>
              <IconFileText size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            {totalClaims.toLocaleString('en-IN')}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              <span className={styles.trendArrow}>↗</span>{' '}
              {approvedClaims > 0 ? `${approvedClaims} approved · ${pendingClaims} pending` : `${totalClaims} total claims`}
            </span>
          </div>
        </div>

        {/* Card 2: Pending Review (Claims + Advances) */}
        <div
          className={`${styles.statCard} ${styles.cardAmber}`}
          onClick={() => router.push(isLead || isAdmin ? '/expenses/approvals' : isServicePerson ? '/expenses/claims' : '/expenses/reports')}
          role="button"
          tabIndex={0}
          title={isLead || isAdmin ? 'Click to review pending approvals' : 'Click to view pending items'}
          onKeyDown={(e) => e.key === 'Enter' && router.push(isLead || isAdmin ? '/expenses/approvals' : isServicePerson ? '/expenses/claims' : '/expenses/reports')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Pending Review</span>
            <div className={styles.microIconBadge}>
              <IconClock size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            {(pendingClaims + pendingAdvances).toLocaleString('en-IN')}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.pillBadgeReview}>
              {(pendingClaims + pendingAdvances) > 0
                ? `${pendingClaims} claims · ${pendingAdvances} advances`
                : '✓ All up to date'}
            </span>
          </div>
        </div>

        {/* Card 3: Approved Claims Spend */}
        <div
          className={`${styles.statCard} ${styles.cardPurple}`}
          onClick={() => router.push('/expenses/reports')}
          role="button"
          tabIndex={0}
          title="Click to view financial expense reports"
          onKeyDown={(e) => e.key === 'Enter' && router.push('/expenses/reports')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>Total Approved Spend</span>
            <div className={styles.microIconBadge}>
              <IconWallet size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            {totalAmountFormatted}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.currencyInfo}>
              Approved site expenses
            </span>
          </div>
        </div>

        {/* Card 4: Cash Advances in Hand / Outstanding */}
        <div
          className={`${styles.statCard} ${styles.cardTeal}`}
          onClick={() => router.push('/expenses/advances')}
          role="button"
          tabIndex={0}
          title="Click to view advance management"
          onKeyDown={(e) => e.key === 'Enter' && router.push('/expenses/advances')}
        >
          <div className={styles.statTopRow}>
            <span className={styles.statTitle}>
              {isServicePerson ? 'Advance in Hand' : isLead ? 'Team Advances' : 'Active Advances'}
            </span>
            <div className={styles.microIconBadge}>
              <IconAdvances size={14} />
            </div>
          </div>
          <div className={styles.statNumber}>
            ₹{Number(activeAdvanceBalance).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className={styles.statFooter}>
            <span className={styles.trendText}>
              {isServicePerson
                ? `₹${Number(totalAdvanceReceived).toLocaleString('en-IN')} Total received`
                : `${totalAdvances} advance requests`}
            </span>
          </div>
        </div>
      </div>

      {/* Dedicated Cash Advance & Settlement Hub for Service Person */}
      {isServicePerson && (
        <div className={styles.advanceHubCard}>
          <div className={styles.advanceHubHeader}>
            <div className={styles.advanceHubTitleGroup}>
              <h2 className={styles.advanceHubTitle}>Cash Advance & Settlement Hub</h2>
              <span className={styles.advanceHubBadge}>
                {totalAdvances > 0 ? `${totalAdvances} Requests` : 'Ready to Request'}
              </span>
            </div>
            <div className={styles.advanceHubActions}>
              <button
                className={styles.advanceHubBtnPrimary}
                onClick={() => router.push('/expenses/advances/new')}
              >
                <IconPlus size={14} /> Request Advance
              </button>
              <button
                className={styles.advanceHubBtnSecondary}
                onClick={() => router.push('/expenses/advances')}
              >
                View History <IconArrowRight size={13} />
              </button>
            </div>
          </div>

          <div className={styles.advanceMetricsGrid}>
            {/* 1. Active Cash in Hand */}
            <div className={`${styles.advanceMetricBox} ${styles.advanceMetricBoxHighlight}`}>
              <div className={styles.advanceMetricLabelRow}>
                <span className={styles.advanceMetricLabel}>Active Cash in Hand</span>
                <IconWallet size={15} style={{ color: '#0d9488' }} />
              </div>
              <div className={`${styles.advanceMetricVal} ${styles.advanceMetricValHighlight}`}>
                ₹{Number(activeAdvanceBalance).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className={styles.advanceMetricSub}>
                {activeAdvanceBalance > 0 ? 'Disbursed funds ready for site visits' : 'No active advance holding'}
              </span>
            </div>

            {/* 2. Total Disbursed */}
            <div className={styles.advanceMetricBox}>
              <div className={styles.advanceMetricLabelRow}>
                <span className={styles.advanceMetricLabel}>Total Advances Received</span>
                <IconAdvances size={15} style={{ color: '#6366f1' }} />
              </div>
              <div className={styles.advanceMetricVal}>
                ₹{Number(totalAdvanceReceived).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className={styles.advanceMetricSub}>
                {approvedAdvances + settledAdvances} approved / paid requests
              </span>
            </div>

            {/* 3. Settled in Claims */}
            <div className={styles.advanceMetricBox}>
              <div className={styles.advanceMetricLabelRow}>
                <span className={styles.advanceMetricLabel}>Settled Against Claims</span>
                <IconCheckCircle size={15} style={{ color: '#10b981' }} />
              </div>
              <div className={styles.advanceMetricVal}>
                ₹{Number(settledAdvanceAmount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className={styles.advanceMetricSub}>
                {settledAdvances} advance{settledAdvances !== 1 ? 's' : ''} reconciled
              </span>
            </div>

            {/* 4. Net Position */}
            <div className={styles.advanceMetricBox}>
              <div className={styles.advanceMetricLabelRow}>
                <span className={styles.advanceMetricLabel}>Net Reconciliation</span>
                <IconBuilding size={15} style={{ color: netBalance >= 0 ? '#059669' : '#d97706' }} />
              </div>
              <div className={`${styles.advanceMetricVal} ${netBalance >= 0 ? styles.advanceMetricValPositive : styles.advanceMetricValNegative}`}>
                ₹{Math.abs(Number(netBalance)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className={styles.advanceMetricSub}>
                {netBalance >= 0 ? '✓ Company reimbursable' : '● Advance return due'}
              </span>
            </div>
          </div>

          {totalAdvanceReceived > 0 && (
            <div className={styles.settlementProgressRow}>
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressFillSettled}
                  style={{ width: `${Math.min(100, Math.round((settledAdvanceAmount / (totalAdvanceReceived || 1)) * 100))}%` }}
                  title={`Settled: ₹${settledAdvanceAmount}`}
                />
                <div
                  className={styles.progressFillActive}
                  style={{ width: `${Math.min(100, Math.round((activeAdvanceBalance / (totalAdvanceReceived || 1)) * 100))}%` }}
                  title={`Active: ₹${activeAdvanceBalance}`}
                />
              </div>
              <div className={styles.progressLegendRow}>
                <div className={styles.progressLegendItem}>
                  <span className={styles.progressDotSettled} />
                  <span>Settled: {Math.round((settledAdvanceAmount / (totalAdvanceReceived || 1)) * 100)}%</span>
                </div>
                <div className={styles.progressLegendItem}>
                  <span className={styles.progressDotActive} />
                  <span>Active in Hand: {Math.round((activeAdvanceBalance / (totalAdvanceReceived || 1)) * 100)}%</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2-Column Analytics & Activity Section */}
      <div className={styles.contentGrid}>
        {/* Left Card: Interactive Expense Category Breakdown */}
        <div className={styles.panelCard}>
          <div className={styles.panelHeader}>
            <div className={styles.panelTitleGroup}>
              <h2 className={styles.panelTitle}>Expense by Category</h2>
              {hasAnyCategoryData && (
                <span className={styles.panelBadge}>
                  Total: ₹{totalCategorized.toLocaleString('en-IN')}
                </span>
              )}
            </div>
            <button
              className={styles.panelActionLink}
              onClick={() => router.push('/expenses/reports')}
              title="View detailed category reports"
            >
              Reports <IconArrowRight size={14} />
            </button>
          </div>

          <div className={styles.chartContainer}>
            {/* Real Y-Axis Scale Marks */}
            <div className={styles.chartYAxis}>
              {yAxisTicks.map((tickVal, idx) => (
                <div key={idx} className={styles.yTick}>
                  <span>{tickVal >= 1000 ? `₹${(tickVal / 1000).toFixed(0)}k` : `₹${tickVal}`}</span>
                  <div className={styles.gridLine} />
                </div>
              ))}
            </div>

            {/* Vertical Bars with Hover Tooltips */}
            <div className={styles.barsRow}>
              {categoryData.map((item) => {
                const heightPercent = maxCategoryVal > 0
                  ? Math.min(Math.max((item.value / (yAxisTicks[0] || 100)) * 100, item.value > 0 ? 8 : 3), 96)
                  : 3;

                const isHovered = hoveredCategory === item.id;

                return (
                  <div
                    key={item.id}
                    className={`${styles.barColumn} ${isHovered ? styles.barColumnHovered : ''}`}
                    onMouseEnter={() => setHoveredCategory(item.id)}
                    onMouseLeave={() => setHoveredCategory(null)}
                  >
                    {/* Tooltip on Hover */}
                    {isHovered && (
                      <div className={styles.chartTooltip}>
                        <div className={styles.tooltipLabel}>{item.fullName}</div>
                        <div className={styles.tooltipValue}>₹{item.value.toLocaleString('en-IN')}</div>
                        <div className={styles.tooltipPct}>{item.pct}% of total</div>
                      </div>
                    )}

                    <div className={styles.barTrack}>
                      <div
                        className={`${styles.barFill} ${item.colorClass} ${isHovered ? styles.barFillActive : ''}`}
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>
                    <span className={styles.barLabel}>{item.label}</span>
                    <span className={styles.barValueSub}>₹{item.value >= 1000 ? `${(item.value / 1000).toFixed(1)}k` : item.value}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Legend Pills Below Chart */}
          <div className={styles.legendContainer}>
            {categoryData.map((item) => (
              <div
                key={item.id}
                className={`${styles.legendItem} ${hoveredCategory === item.id ? styles.legendItemActive : ''}`}
                onMouseEnter={() => setHoveredCategory(item.id)}
                onMouseLeave={() => setHoveredCategory(null)}
              >
                <span className={`${styles.legendDot} ${item.dotClass}`} />
                <span className={styles.legendLabel}>{item.label}</span>
                <span className={styles.legendPct}>{item.pct}%</span>
              </div>
            ))}
          </div>

          {!hasAnyCategoryData && (
            <p className={styles.emptyChartNote}>
              No categorized expenses recorded yet. Amounts will automatically populate as claims are approved.
            </p>
          )}
        </div>

        {/* Right Card: Filterable Unified Activity Feed (Claims + Advances) */}
        <div className={styles.panelCard}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Recent Activity</h2>

            {/* In-Place Quick Filter Tabs */}
            <div className={styles.filterTabs}>
              <button
                className={`${styles.filterTab} ${activeFilter === 'ALL' ? styles.filterTabActive : ''}`}
                onClick={() => setActiveFilter('ALL')}
              >
                All
              </button>
              <button
                className={`${styles.filterTab} ${activeFilter === 'CLAIMS' ? styles.filterTabActive : ''}`}
                onClick={() => setActiveFilter('CLAIMS')}
              >
                Claims
              </button>
              <button
                className={`${styles.filterTab} ${activeFilter === 'ADVANCES' ? styles.filterTabActive : ''}`}
                onClick={() => setActiveFilter('ADVANCES')}
              >
                Advances
              </button>
              <button
                className={`${styles.filterTab} ${activeFilter === 'PENDING' ? styles.filterTabActive : ''}`}
                onClick={() => setActiveFilter('PENDING')}
              >
                Pending
              </button>
            </div>
          </div>

          <div className={styles.expensesList}>
            {filteredActivities.length === 0 ? (
              <div className={styles.emptyStateBox}>
                <div className={styles.emptyIconCircle}>
                  <IconFileText size={28} />
                </div>
                <h3 className={styles.emptyStateTitle}>
                  {activeFilter === 'ALL' ? 'No recent activity' : `No ${activeFilter.toLowerCase()} found`}
                </h3>
                <p className={styles.emptyStateSub}>
                  {activeFilter === 'ADVANCES'
                    ? 'No cash advance requests found.'
                    : activeFilter === 'CLAIMS'
                    ? 'No expense claims submitted.'
                    : 'No expense or advance records match this view.'}
                </p>
                {isServicePerson && activeFilter === 'ADVANCES' && (
                  <button
                    className={styles.emptyActionBtn}
                    onClick={() => router.push('/expenses/advances/new')}
                  >
                    <IconPlus size={15} /> Request Advance
                  </button>
                )}
                {isServicePerson && activeFilter !== 'ADVANCES' && (
                  <button
                    className={styles.emptyActionBtn}
                    onClick={() => router.push('/expenses/new')}
                  >
                    <IconPlus size={15} /> Create First Claim
                  </button>
                )}
              </div>
            ) : (
              filteredActivities.slice(0, 6).map((item) => {
                const isAdvance = item.feedType === 'ADVANCE';
                const formattedDate = new Date(
                  (isAdvance ? item.requestedDate : item.claimDate) || item.createdAt || Date.now()
                ).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });

                const primaryCategory = isAdvance
                  ? 'Cash Advance'
                  : item.items?.[0]?.category || 'General';

                const itemTitle = isAdvance
                  ? item.purpose || (item.customer ? `Advance for ${item.customer}` : item.advanceNumber)
                  : item.submitter?.name || item.purpose || item.claimNumber;

                const refNumber = isAdvance ? item.advanceNumber : item.claimNumber;
                const statusUpper = (item.status || 'PENDING').toUpperCase();
                const amountVal = isAdvance ? item.amount : item.totalAmount;

                return (
                  <div
                    key={`${item.feedType}-${item.id}`}
                    className={styles.expenseRow}
                    onClick={() => router.push(isAdvance ? `/advances/${item.id}` : `/expenses/${item.id}`)}
                    role="button"
                    tabIndex={0}
                    title={`Click to view ${isAdvance ? 'advance' : 'claim'} details`}
                    onKeyDown={(e) => e.key === 'Enter' && router.push(isAdvance ? `/advances/${item.id}` : `/expenses/${item.id}`)}
                  >
                    <div className={styles.expenseInfoLeft}>
                      <div className={isAdvance ? styles.advanceIconCircle : styles.itemIconCircle}>
                        {isAdvance ? <IconAdvances size={18} /> : getCategoryIcon(primaryCategory)}
                      </div>
                      <div className={styles.itemTitleGroup}>
                        <span className={styles.itemMainTitle}>{itemTitle}</span>
                        <div className={styles.itemMetaLine}>
                          <span className={`${styles.itemTypeBadge} ${isAdvance ? styles.itemTypeAdvance : styles.itemTypeClaim}`}>
                            {isAdvance ? 'Advance' : 'Claim'}
                          </span>
                          <span className={styles.itemDateSub}>{formattedDate}</span>
                          <span className={styles.metaDot}>•</span>
                          <span className={styles.itemClaimNo}>{refNumber}</span>
                          {item.customer && (
                            <>
                              <span className={styles.metaDot}>•</span>
                              <span className={styles.categoryTag}>{item.customer}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className={styles.expenseInfoRight}>
                      <div className={styles.itemAmountCol}>
                        <span className={styles.itemAmountText}>
                          ₹{Number(amountVal || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className={styles.itemStatusCol}>
                        <span
                          className={`${styles.statusPill} ${
                            statusUpper === 'APPROVED' ? styles.statusApproved :
                            statusUpper === 'PAID' ? styles.statusPaid :
                            statusUpper === 'SETTLED' ? styles.statusSettled :
                            statusUpper === 'PENDING' ? styles.statusPending :
                            statusUpper === 'REJECTED' ? styles.statusRejected : styles.statusDraft
                          }`}
                        >
                          <span className={styles.statusDot} />
                          {statusUpper}
                        </span>
                      </div>

                      <div className={styles.rowChevron}>
                        <IconChevronRight size={16} />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {filteredActivities.length > 0 && (
            <div className={styles.panelFooter}>
              <button
                className={styles.viewAllBtn}
                onClick={() => router.push(
                  activeFilter === 'ADVANCES'
                    ? '/advances'
                    : isServicePerson ? '/expenses' : '/reports'
                )}
              >
                {activeFilter === 'ADVANCES'
                  ? `View all advances (${totalAdvances})`
                  : `View all claims & advances (${totalClaims + totalAdvances})`} <IconArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
