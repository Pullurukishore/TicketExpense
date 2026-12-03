'use client';

import React, { useState, useEffect, useMemo, use } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import ProofViewerModal from '@/components/ProofViewerModal';
import { resolveProofUrl, isPdfUrl } from '@/lib/proofUtils';

const STATUS_COLORS = {
  DRAFT: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
  PENDING: { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
  APPROVED: { bg: '#d1fae5', color: '#065f46', border: '#a7f3d0' },
  REJECTED: { bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' },
  PAID: { bg: '#e0f2fe', color: '#075985', border: '#bae6fd' },
};

function extractAllReceipts(claim) {
  if (!claim) return [];
  const set = new Set();
  const addUrls = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach((u) => {
        if (typeof u === 'string' && u.trim()) set.add(u.trim());
        else if (u && typeof u.url === 'string') set.add(u.url.trim());
      });
    } else if (typeof val === 'string') {
      val.split(',').forEach((s) => {
        const clean = s.trim();
        if (clean) set.add(clean);
      });
    }
  };

  addUrls(claim.receipts);
  if (Array.isArray(claim.items)) {
    claim.items.forEach((it) => {
      addUrls(it.receiptUrl);
    });
  }
  return Array.from(set);
}

export default function DedicatedPoDetailPage({ params }) {
  const resolvedParams = use(params);
  const rawPoNo = resolvedParams?.poNo || '';
  const poNo = decodeURIComponent(rawPoNo);

  const router = useRouter();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copyToast, setCopyToast] = useState(null);

  // Active Tab inside the Dossier: 'items' | 'equipment' | 'engineers' | 'receipts' | 'claims'
  const [activeTab, setActiveTab] = useState('items');
  const [searchQuery, setSearchQuery] = useState('');

  // Proof Viewer Modal State
  const [proofViewer, setProofViewer] = useState({
    open: false,
    proofs: [],
    index: 0,
    title: '',
    subtitle: '',
  });

  // Fetch all claims & intelligence for this PO / SO
  useEffect(() => {
    async function fetchPoDetails() {
      if (!poNo) return;
      setLoading(true);
      setError(null);
      try {
        const res = await api.get(`/expense-reports/poso-costing?poSoNo=${encodeURIComponent(poNo)}`);
        const payload = res.data;
        const normalized = Array.isArray(payload)
          ? { claims: payload.flatMap((g) => g.claims || []) }
          : payload;
        setData(normalized);
      } catch (err) {
        console.error('Failed to load PO details:', err);
        setError(err?.response?.data?.error || 'Failed to fetch PO / SO details');
      } finally {
        setLoading(false);
      }
    }
    fetchPoDetails();
  }, [poNo]);

  // Claims matching this exact PO / SO
  const poClaims = useMemo(() => {
    if (!data?.claims) return [];
    return data.claims.filter(
      (c) => c.poSoNo && c.poSoNo.trim().toLowerCase() === poNo.trim().toLowerCase()
    );
  }, [data?.claims, poNo]);

  // Aggregate metrics and details
  const poSummary = useMemo(() => {
    const claims = poClaims;
    const totalAmount = claims.reduce((s, c) => s + (parseFloat(c.totalAmount) || 0), 0);
    const customers = new Set();
    const locations = new Set();
    const zones = new Set();
    const engineersMap = new Map();
    const catTotals = { TRAVELLING: 0, DA: 0, ROOMS: 0, OTHERS: 0 };
    let earliestDate = null;
    let latestDate = null;

    const allItems = [];
    const equipmentLogs = [];
    const allReceipts = [];

    claims.forEach((c) => {
      if (c.customer) customers.add(c.customer);
      if (c.location) locations.add(c.location);
      const z = c.zone || c.submitter?.zone;
      if (z) zones.add(z);

      const cDate = new Date(c.claimDate);
      if (!earliestDate || cDate < new Date(earliestDate)) earliestDate = c.claimDate;
      if (!latestDate || cDate > new Date(latestDate)) latestDate = c.claimDate;

      // Engineer tracking
      if (c.submitter) {
        const engId = c.submitter.id || c.submitter.name;
        if (!engineersMap.has(engId)) {
          engineersMap.set(engId, {
            id: engId,
            name: c.submitter.name,
            employeeCode: c.submitter.employeeCode,
            zone: c.submitter.zone,
            visitsCount: 0,
            totalSpent: 0,
            catSpend: { TRAVELLING: 0, DA: 0, ROOMS: 0, OTHERS: 0 },
          });
        }
        const eng = engineersMap.get(engId);
        eng.visitsCount += 1;
        eng.totalSpent += parseFloat(c.totalAmount) || 0;
      }

      // Equipment / Machine & Service Ticket
      if (c.ticketNo || c.machineNo || c.purpose) {
        equipmentLogs.push({
          id: `eq-${c.id}`,
          claimId: c.id,
          claimNumber: c.claimNumber,
          date: c.claimDate,
          customer: c.customer,
          location: c.location,
          ticketNo: c.ticketNo || '—',
          machineNo: c.machineNo || '—',
          purpose: c.purpose || 'Site Service',
          engineer: c.submitter?.name || 'Engineer',
          amount: c.totalAmount,
          status: c.status,
        });
      }

      // Line items breakdown
      (c.items || []).forEach((it, idx) => {
        const cat = it.category || 'OTHERS';
        const amt = parseFloat(it.amount) || 0;
        catTotals[cat] = (catTotals[cat] || 0) + amt;

        if (c.submitter) {
          const eng = engineersMap.get(c.submitter.id || c.submitter.name);
          if (eng) eng.catSpend[cat] = (eng.catSpend[cat] || 0) + amt;
        }

        allItems.push({
          id: `${c.id}-it-${idx}`,
          claimId: c.id,
          claimNumber: c.claimNumber,
          date: c.claimDate,
          category: cat,
          description: it.description || '—',
          amount: amt,
          customer: c.customer,
          location: c.location,
          engineer: c.submitter?.name || 'Engineer',
          engineerCode: c.submitter?.employeeCode || 'SP',
          engineerZone: z,
          receiptUrl: it.receiptUrl || null,
          status: c.status,
        });

        // Receipt tracking
        if (it.receiptUrl) {
          allReceipts.push({
            url: it.receiptUrl,
            category: cat,
            description: it.description,
            claimNumber: c.claimNumber,
            date: c.claimDate,
            amount: amt,
            engineer: c.submitter?.name,
          });
        }
      });

      // Claim-level receipts if any
      const cReceipts = extractAllReceipts(c);
      cReceipts.forEach((u) => {
        if (!allReceipts.some((r) => r.url === u)) {
          allReceipts.push({
            url: u,
            category: 'CLAIM_RECEIPT',
            description: `Claim #${c.claimNumber} Receipt`,
            claimNumber: c.claimNumber,
            date: c.claimDate,
            amount: c.totalAmount,
            engineer: c.submitter?.name,
          });
        }
      });
    });

    return {
      totalAmount,
      claimsCount: claims.length,
      itemsCount: allItems.length,
      customers: Array.from(customers),
      locations: Array.from(locations),
      zones: Array.from(zones),
      engineers: Array.from(engineersMap.values()),
      catTotals,
      earliestDate,
      latestDate,
      allItems: allItems.sort((a, b) => new Date(b.date) - new Date(a.date)),
      equipmentLogs: equipmentLogs.sort((a, b) => new Date(b.date) - new Date(a.date)),
      allReceipts,
    };
  }, [poClaims]);

  // Filtered line items by search query
  const filteredItems = useMemo(() => {
    const list = poSummary.allItems;
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (it) =>
        it.description.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.engineer.toLowerCase().includes(q) ||
        (it.customer || '').toLowerCase().includes(q) ||
        it.claimNumber.toLowerCase().includes(q)
    );
  }, [poSummary.allItems, searchQuery]);

  // Filtered equipment logs
  const filteredEquipment = useMemo(() => {
    const list = poSummary.equipmentLogs;
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (eq) =>
        eq.ticketNo.toLowerCase().includes(q) ||
        eq.machineNo.toLowerCase().includes(q) ||
        eq.purpose.toLowerCase().includes(q) ||
        eq.engineer.toLowerCase().includes(q) ||
        (eq.customer || '').toLowerCase().includes(q)
    );
  }, [poSummary.equipmentLogs, searchQuery]);

  // Copy PO handler
  const handleCopyPo = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(poNo);
      setCopyToast(`Copied ${poNo} to clipboard!`);
      setTimeout(() => setCopyToast(null), 2500);
    }
  };

  // Open Proof Lightbox
  const handleOpenProof = (receiptUrl, title = '', subtitle = '') => {
    const allUrls = poSummary.allReceipts.map((r) => r.url);
    const idx = allUrls.indexOf(receiptUrl);
    setProofViewer({
      open: true,
      proofs: allUrls.length > 0 ? allUrls : [receiptUrl],
      index: idx >= 0 ? idx : 0,
      title: title || `PO ${poNo} Receipt`,
      subtitle: subtitle || 'Verified expense proof',
    });
  };

  // Export Comprehensive PO Statement CSV
  const handleExportCsv = () => {
    const headers = [
      'Record Type',
      'Date',
      'PO / SO Number',
      'Claim #',
      'Customer',
      'Location',
      'Engineer',
      'Employee Code',
      'Category',
      'Description / Purpose',
      'Ticket No',
      'Machine No',
      'Amount (INR)',
      'Status',
    ];

    const rows = [];

    // Line items
    poSummary.allItems.forEach((it) => {
      rows.push([
        'Cost Line Item',
        `"${new Date(it.date).toLocaleDateString('en-IN')}"`,
        `"${poNo}"`,
        `"${it.claimNumber}"`,
        `"${(it.customer || '').replace(/"/g, '""')}"`,
        `"${(it.location || '').replace(/"/g, '""')}"`,
        `"${(it.engineer || '').replace(/"/g, '""')}"`,
        `"${it.engineerCode || ''}"`,
        `"${it.category}"`,
        `"${(it.description || '').replace(/"/g, '""')}"`,
        '""',
        '""',
        it.amount,
        `"${it.status}"`,
      ]);
    });

    // Equipment logs
    poSummary.equipmentLogs.forEach((eq) => {
      rows.push([
        'Machine Service Log',
        `"${new Date(eq.date).toLocaleDateString('en-IN')}"`,
        `"${poNo}"`,
        `"${eq.claimNumber}"`,
        `"${(eq.customer || '').replace(/"/g, '""')}"`,
        `"${(eq.location || '').replace(/"/g, '""')}"`,
        `"${(eq.engineer || '').replace(/"/g, '""')}"`,
        '""',
        '"EQUIPMENT_LOG"',
        `"${(eq.purpose || '').replace(/"/g, '""')}"`,
        `"${eq.ticketNo}"`,
        `"${eq.machineNo}"`,
        eq.amount,
        `"${eq.status}"`,
      ]);
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safePo = poNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `Kardex_PO_${safePo}_Comprehensive_Dossier_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleBack = () => {
    router.push('/expenses/reports/poso');
  };

  if (loading) {
    return (
      <div className={styles.posoFullPage}>
        <div className={styles.topNavRow}>
          <button type="button" className={styles.backBtn} onClick={handleBack}>
            <span>←</span> Back to PO / SO Costing
          </button>
        </div>
        <div className={styles.loadingBox}>
          <div style={{ fontSize: 24, marginBottom: 8 }}>🔄</div>
          <div>Loading complete intelligence dossier for PO / SO: {poNo}...</div>
        </div>
      </div>
    );
  }

  if (error || poClaims.length === 0) {
    return (
      <div className={styles.posoFullPage}>
        <div className={styles.topNavRow}>
          <button type="button" className={styles.backBtn} onClick={handleBack}>
            <span>←</span> Back to PO / SO Costing
          </button>
        </div>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>⚠️</div>
          <h2 style={{ fontSize: 18, color: '#0f172a', marginBottom: 8 }}>
            No Data Found for PO / SO: {poNo}
          </h2>
          <p style={{ fontSize: 13, color: '#64748b', maxWidth: 460, margin: '0 auto 16px' }}>
            {error || 'No approved or submitted expenses match this PO / SO order number.'}
          </p>
          <button type="button" className={styles.actionBtnPrimary} onClick={handleBack}>
            Return to PO / SO Costing
          </button>
        </div>
      </div>
    );
  }

  const { totalAmount, catTotals } = poSummary;
  const travelPct = Math.round((catTotals.TRAVELLING / (totalAmount || 1)) * 100) || 0;
  const daPct = Math.round((catTotals.DA / (totalAmount || 1)) * 100) || 0;
  const roomPct = Math.round((catTotals.ROOMS / (totalAmount || 1)) * 100) || 0;
  const othersPct = Math.round((catTotals.OTHERS / (totalAmount || 1)) * 100) || 0;

  return (
    <div className={styles.posoFullPage}>
      {/* ==================== 1. TOP NAVIGATION & ACTIONS BAR ==================== */}
      <div className={styles.topNavRow}>
        <div className={styles.navBreadcrumbGroup}>
          <button type="button" className={styles.backBtn} onClick={handleBack}>
            <span>←</span> Back to PO / SO Costing
          </button>
          <div className={styles.breadcrumbs}>
            <button type="button" className={styles.breadcrumbLink} onClick={() => router.push('/expenses/reports')}>
              📊 Monthly Reports
            </button>
            <span className={styles.breadcrumbSep}>/</span>
            <button type="button" className={styles.breadcrumbLink} onClick={handleBack}>
              🏷️ PO / SO Costing
            </button>
            <span className={styles.breadcrumbSep}>/</span>
            <span className={styles.breadcrumbCurrent}>{poNo}</span>
          </div>
        </div>

        <div className={styles.navActions}>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handleExportCsv}
            title="Download comprehensive multi-table statement (CSV)"
          >
            <span>📥</span> Export Dossier (CSV)
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handlePrint}
            title="Print PO Statement"
          >
            <span>🖨️</span> Print Dossier
          </button>
        </div>
      </div>

      {copyToast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            background: '#065f46',
            color: '#ffffff',
            padding: '10px 18px',
            borderRadius: 8,
            boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
            zIndex: 9999,
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          ✓ {copyToast}
        </div>
      )}

      {/* ==================== 2. EXECUTIVE HERO DOSSIER ==================== */}
      <div className={styles.heroDossier}>
        <div className={styles.heroLeft}>
          <div className={styles.heroTitleRow}>
            <span className={styles.heroPoBadge}>
              🏷️ {poNo}
            </span>
            <button
              type="button"
              className={styles.heroCopyBtn}
              onClick={handleCopyPo}
              title="Copy PO Number"
            >
              📋 Copy PO
            </button>
            <span className={styles.heroCountPill}>
              {poSummary.claimsCount} {poSummary.claimsCount === 1 ? 'Site Visit' : 'Site Visits'} Combined
            </span>
            <span className={styles.heroCountPill} style={{ background: '#ecfdf5', color: '#047857' }}>
              {poSummary.itemsCount} Cost Items
            </span>
            {poSummary.zones.map((z) => (
              <span key={z} className={styles.heroZonePill}>
                📍 Zone: {z}
              </span>
            ))}
          </div>

          <div className={styles.heroMetaGrid}>
            <div className={styles.heroMetaItem}>
              <strong>🏢 Customer:</strong> {poSummary.customers.join(', ') || '—'}
            </div>
            {poSummary.locations.length > 0 && (
              <>
                <span className={styles.heroMetaDot}>•</span>
                <div className={styles.heroMetaItem}>
                  <strong>📍 Site Location:</strong> {poSummary.locations.join(', ')}
                </div>
              </>
            )}
            {poSummary.engineers.length > 0 && (
              <>
                <span className={styles.heroMetaDot}>•</span>
                <div className={styles.heroMetaItem}>
                  <strong>👤 Engineers:</strong>{' '}
                  {poSummary.engineers.map((e) => e.name).join(', ')}
                </div>
              </>
            )}
            {poSummary.earliestDate && (
              <>
                <span className={styles.heroMetaDot}>•</span>
                <div className={styles.heroMetaItem}>
                  <strong>📅 Active Period:</strong>{' '}
                  {new Date(poSummary.earliestDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                  {poSummary.earliestDate !== poSummary.latestDate && (
                    <>
                      {' — '}
                      {new Date(poSummary.latestDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className={styles.heroRight}>
          <span className={styles.heroSpendLabel}>TOTAL PROJECT EXPENDITURE</span>
          <div className={styles.heroSpendAmount}>
            ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span className={styles.heroSpendSub}>
            Across {poSummary.claimsCount} site claims & {poSummary.itemsCount} itemized lines
          </span>
        </div>
      </div>

      {/* ==================== 3. FINANCIAL CATEGORY INTELLIGENCE (4 KPIS) ==================== */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: '#eef2ff', color: '#4338ca' }}>
            🚗
          </div>
          <div className={styles.kpiContent}>
            <span className={styles.kpiLabel}>Travel & Commute</span>
            <span className={styles.kpiValue}>
              ₹{catTotals.TRAVELLING.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
            <div className={styles.kpiSub}>
              <span className={styles.kpiSubBadge}>{travelPct}%</span> of PO budget
            </div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: '#ecfdf5', color: '#047857' }}>
            🍽️
          </div>
          <div className={styles.kpiContent}>
            <span className={styles.kpiLabel}>Daily Allowance (DA)</span>
            <span className={styles.kpiValue}>
              ₹{catTotals.DA.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
            <div className={styles.kpiSub}>
              <span className={styles.kpiSubBadge}>{daPct}%</span> of PO budget
            </div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: '#fffbeb', color: '#b45309' }}>
            🏨
          </div>
          <div className={styles.kpiContent}>
            <span className={styles.kpiLabel}>Lodging & Hotel Rooms</span>
            <span className={styles.kpiValue}>
              ₹{catTotals.ROOMS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
            <div className={styles.kpiSub}>
              <span className={styles.kpiSubBadge}>{roomPct}%</span> of PO budget
            </div>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiIconWrap} style={{ background: '#faf5ff', color: '#7e22ce' }}>
            📦
          </div>
          <div className={styles.kpiContent}>
            <span className={styles.kpiLabel}>Spares, Materials & Other</span>
            <span className={styles.kpiValue}>
              ₹{catTotals.OTHERS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
            <div className={styles.kpiSub}>
              <span className={styles.kpiSubBadge}>{othersPct}%</span> of PO budget
            </div>
          </div>
        </div>
      </div>

      {/* ==================== 4. MULTI-DIMENSIONAL DETAIL SECTIONS ==================== */}
      <div className={styles.dossierSectionCard}>
        {/* Tab Header Bar */}
        <div className={styles.dossierTabBar}>
          <div className={styles.tabGroup}>
            <button
              type="button"
              className={`${styles.tabBtn} ${activeTab === 'items' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('items')}
            >
              <span>📋</span> Itemized Cost Ledger
              <span className={styles.tabBadge}>{poSummary.allItems.length}</span>
            </button>

            <button
              type="button"
              className={`${styles.tabBtn} ${activeTab === 'equipment' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('equipment')}
            >
              <span>🛠️</span> Equipment & Tickets Log
              <span className={styles.tabBadge}>{poSummary.equipmentLogs.length}</span>
            </button>

            <button
              type="button"
              className={`${styles.tabBtn} ${activeTab === 'engineers' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('engineers')}
            >
              <span>👥</span> Engineer Allocation
              <span className={styles.tabBadge}>{poSummary.engineers.length}</span>
            </button>

            <button
              type="button"
              className={`${styles.tabBtn} ${activeTab === 'receipts' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('receipts')}
            >
              <span>📎</span> Verified Invoices Vault
              <span className={styles.tabBadge}>{poSummary.allReceipts.length}</span>
            </button>

            <button
              type="button"
              className={`${styles.tabBtn} ${activeTab === 'claims' ? styles.tabBtnActive : ''}`}
              onClick={() => setActiveTab('claims')}
            >
              <span>📄</span> Site Visit Claims
              <span className={styles.tabBadge}>{poClaims.length}</span>
            </button>
          </div>

          {(activeTab === 'items' || activeTab === 'equipment') && (
            <div className={styles.tabSearchBox}>
              <span>🔍</span>
              <input
                type="text"
                className={styles.tabSearchInput}
                placeholder="Search descriptions, tickets, engineers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
                >
                  ✕
                </button>
              )}
            </div>
          )}
        </div>

        {/* TAB CONTENT 1: ITEMIZED COST LEDGER (LINE BY LINE) */}
        {activeTab === 'items' && (
          <div className={styles.tableWrapper}>
            <table className={styles.dossierTable}>
              <thead>
                <tr>
                  <th style={{ width: '12%' }}>Date</th>
                  <th style={{ width: '14%' }}>Category</th>
                  <th style={{ width: '28%' }}>Item Description / Route / Hotel</th>
                  <th style={{ width: '16%' }}>Claimant Engineer</th>
                  <th style={{ width: '14%' }}>Customer & Site</th>
                  <th style={{ width: '10%', textAlign: 'right' }}>Amount (₹)</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>Proof</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                      No cost line items match your search.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => {
                    const catClass =
                      it.category === 'TRAVELLING'
                        ? styles.catTravel
                        : it.category === 'DA'
                        ? styles.catDA
                        : it.category === 'ROOMS'
                        ? styles.catRoom
                        : styles.catOthers;

                    return (
                      <tr key={it.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>
                            {new Date(it.date).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#6366f1', fontFamily: 'monospace' }}>
                            #{it.claimNumber}
                          </div>
                        </td>

                        <td>
                          <span className={`${styles.catBadge} ${catClass}`}>
                            {it.category === 'TRAVELLING'
                              ? '🚗 Travel'
                              : it.category === 'DA'
                              ? '🍽️ DA'
                              : it.category === 'ROOMS'
                              ? '🏨 Room'
                              : '📦 Other'}
                          </span>
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>
                            {it.description || '—'}
                          </div>
                        </td>

                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div className={styles.techAvatar}>
                              {it.engineer?.charAt(0).toUpperCase() || 'E'}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{it.engineer}</div>
                              {it.engineerZone && (
                                <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                                  <span style={{ background: '#ede9fe', color: '#5b21b6', padding: '1px 5px', borderRadius: 4 }}>
                                    {it.engineerZone}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{it.customer || '—'}</div>
                          <div style={{ fontSize: 11, color: '#64748b' }}>📍 {it.location || 'Site'}</div>
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <span style={{ fontWeight: 800, color: '#1e1b4b', fontSize: 13.5 }}>
                            ₹{it.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </td>

                        <td style={{ textAlign: 'center' }}>
                          {it.receiptUrl ? (
                            <button
                              type="button"
                              className={styles.proofThumbBtn}
                              onClick={() => handleOpenProof(it.receiptUrl, it.description, `Claim #${it.claimNumber}`)}
                              title="Inspect original proof voucher"
                            >
                              📎 View
                            </button>
                          ) : (
                            <span style={{ fontSize: 11, color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>Total Cost for {filteredItems.length} Itemized Lines:</td>
                  <td style={{ textAlign: 'right', color: '#16a34a', fontSize: 15 }}>
                    ₹{filteredItems.reduce((s, it) => s + it.amount, 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* TAB CONTENT 2: EQUIPMENT & KARDEX SERVICE LOG */}
        {activeTab === 'equipment' && (
          <div className={styles.tableWrapper}>
            <table className={styles.dossierTable}>
              <thead>
                <tr>
                  <th style={{ width: '14%' }}>Ticket Number</th>
                  <th style={{ width: '14%' }}>Machine Serial #</th>
                  <th style={{ width: '22%' }}>Service Purpose / Task</th>
                  <th style={{ width: '18%' }}>Customer Site</th>
                  <th style={{ width: '14%' }}>Engineer</th>
                  <th style={{ width: '10%' }}>Date</th>
                  <th style={{ width: '8%', textAlign: 'right' }}>Claim #</th>
                </tr>
              </thead>
              <tbody>
                {filteredEquipment.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                      No equipment or ticket logs found for this PO.
                    </td>
                  </tr>
                ) : (
                  filteredEquipment.map((eq) => (
                    <tr key={eq.id}>
                      <td>
                        <span style={{ background: '#e0e7ff', color: '#3730a3', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12 }}>
                          🎫 {eq.ticketNo}
                        </span>
                      </td>

                      <td>
                        <span style={{ background: '#f1f5f9', color: '#0f172a', padding: '3px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12, fontFamily: 'monospace' }}>
                          ⚙️ {eq.machineNo}
                        </span>
                      </td>

                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{eq.purpose}</div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 600 }}>{eq.customer}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>📍 {eq.location}</div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 600 }}>{eq.engineer}</div>
                      </td>

                      <td>
                        <div style={{ fontSize: 12, color: '#475569' }}>
                          {new Date(eq.date).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <code style={{ color: '#6366f1' }}>#{eq.claimNumber}</code>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB CONTENT 3: ENGINEER RESOURCE ALLOCATION */}
        {activeTab === 'engineers' && (
          <div className={styles.tableWrapper}>
            <table className={styles.dossierTable}>
              <thead>
                <tr>
                  <th style={{ width: '26%' }}>Service Engineer</th>
                  <th style={{ width: '16%' }}>Zone</th>
                  <th style={{ width: '10%', textAlign: 'center' }}>Site Visits</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>🚗 Travel</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>🍽️ DA</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>🏨 Room</th>
                  <th style={{ width: '11%', textAlign: 'right' }}>Total Spent</th>
                </tr>
              </thead>
              <tbody>
                {poSummary.engineers.map((eng) => (
                  <tr key={eng.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className={styles.techAvatar}>
                          {eng.name?.charAt(0).toUpperCase() || 'E'}
                        </div>
                        <span style={{ fontWeight: 700, color: '#0f172a' }}>{eng.name}</span>
                      </div>
                    </td>

                    <td>
                      <span className={styles.heroZonePill} style={{ background: '#ede9fe', color: '#5b21b6' }}>
                        {eng.zone || 'General'}
                      </span>
                    </td>

                    <td style={{ textAlign: 'center', fontWeight: 800 }}>
                      {eng.visitsCount}
                    </td>

                    <td style={{ textAlign: 'right', color: '#4338ca', fontWeight: 600 }}>
                      ₹{eng.catSpend.TRAVELLING.toLocaleString('en-IN')}
                    </td>

                    <td style={{ textAlign: 'right', color: '#047857', fontWeight: 600 }}>
                      ₹{eng.catSpend.DA.toLocaleString('en-IN')}
                    </td>

                    <td style={{ textAlign: 'right', color: '#b45309', fontWeight: 600 }}>
                      ₹{eng.catSpend.ROOMS.toLocaleString('en-IN')}
                    </td>

                    <td style={{ textAlign: 'right', fontWeight: 900, color: '#1e1b4b', fontSize: 14 }}>
                      ₹{eng.totalSpent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={7}>Total Deployed Engineer Cost:</td>
                  <td style={{ textAlign: 'right', color: '#16a34a', fontSize: 15 }}>
                    ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* TAB CONTENT 4: ORIGINAL RECEIPTS & INVOICES VAULT */}
        {activeTab === 'receipts' && (
          <div>
            {poSummary.allReceipts.length === 0 ? (
              <div style={{ padding: '48px', textAlign: 'center', color: '#64748b' }}>
                No receipts or invoice proof files uploaded for this PO.
              </div>
            ) : (
              <div className={styles.receiptsGrid}>
                {poSummary.allReceipts.map((r, idx) => {
                  const fullUrl = resolveProofUrl(r.url);
                  const isPdf = isPdfUrl(r.url);

                  return (
                    <div
                      key={idx}
                      className={styles.receiptCard}
                      onClick={() => handleOpenProof(r.url, r.description, `Claim #${r.claimNumber}`)}
                    >
                      <div className={styles.receiptPreviewBox}>
                        {isPdf ? (
                          <div className={styles.receiptPdfBox}>
                            <span style={{ fontSize: 32 }}>📄</span>
                            <span>PDF Document</span>
                          </div>
                        ) : (
                          <img
                            src={fullUrl}
                            alt={r.description || 'Receipt'}
                            className={styles.receiptPreviewImg}
                            loading="lazy"
                          />
                        )}
                      </div>

                      <div className={styles.receiptCardBody}>
                        <div className={styles.receiptCardTitle} title={r.description}>
                          {r.description || `Proof ${idx + 1}`}
                        </div>
                        <div className={styles.receiptCardMeta}>
                          <span>#{r.claimNumber}</span>
                          <span style={{ fontWeight: 700, color: '#1e1b4b' }}>
                            ₹{Number(r.amount || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
                          {r.engineer} • {new Date(r.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB CONTENT 5: SITE VISIT CLAIMS SUMMARY */}
        {activeTab === 'claims' && (
          <div className={styles.tableWrapper}>
            <table className={styles.dossierTable}>
              <thead>
                <tr>
                  <th style={{ width: '14%' }}>Date & Claim #</th>
                  <th style={{ width: '18%' }}>Customer & Site</th>
                  <th style={{ width: '16%' }}>Engineer & Zone</th>
                  <th style={{ width: '24%' }}>Purpose & Equipment</th>
                  <th style={{ width: '12%', textAlign: 'right' }}>Claim Amount</th>
                  <th style={{ width: '10%', textAlign: 'center' }}>Status</th>
                  <th style={{ width: '6%', textAlign: 'center' }}>Proofs</th>
                </tr>
              </thead>
              <tbody>
                {poClaims.map((c) => {
                  const claimReceipts = extractAllReceipts(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>
                          {new Date(c.claimDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <code style={{ fontSize: 11, color: '#6366f1' }}>#{c.claimNumber}</code>
                      </td>

                      <td>
                        <div style={{ fontWeight: 700 }}>{c.customer || '—'}</div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>📍 {c.location || 'Site'}</div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 600 }}>{c.submitter?.name || 'Engineer'}</div>
                        {(c.zone || c.submitter?.zone) && (
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                            <span style={{ background: '#ede9fe', color: '#5b21b6', padding: '1px 5px', borderRadius: 4 }}>
                              {c.zone || c.submitter?.zone}
                            </span>
                          </div>
                        )}
                      </td>

                      <td>
                        <div style={{ fontWeight: 600, color: '#1e293b' }}>{c.purpose || 'Site Visit'}</div>
                        <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                          {c.ticketNo && <span>Tkt: {c.ticketNo} </span>}
                          {c.machineNo && <span>• Mach: {c.machineNo}</span>}
                        </div>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <span style={{ fontWeight: 800, fontSize: 14, color: '#1e1b4b' }}>
                          ₹{c.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <span
                          style={{
                            fontSize: 10,
                            padding: '2px 8px',
                            borderRadius: 12,
                            fontWeight: 700,
                            background: STATUS_COLORS[c.status]?.bg,
                            color: STATUS_COLORS[c.status]?.color,
                            border: `1px solid ${STATUS_COLORS[c.status]?.border}`,
                          }}
                        >
                          {c.status}
                        </span>
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {claimReceipts.length > 0 ? (
                          <button
                            type="button"
                            className={styles.proofThumbBtn}
                            onClick={() => handleOpenProof(claimReceipts[0], `Claim #${c.claimNumber}`, c.purpose)}
                          >
                            📎 {claimReceipts.length}
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>Combined Total for All {poClaims.length} Claims:</td>
                  <td style={{ textAlign: 'right', color: '#16a34a', fontSize: 15 }}>
                    ₹{totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ==================== 5. PROOF VIEWER MODAL ==================== */}
      <ProofViewerModal
        isOpen={proofViewer.open}
        onClose={() => setProofViewer((prev) => ({ ...prev, open: false }))}
        proofs={proofViewer.proofs}
        initialIndex={proofViewer.index}
        title={proofViewer.title}
        subtitle={proofViewer.subtitle}
      />
    </div>
  );
}

