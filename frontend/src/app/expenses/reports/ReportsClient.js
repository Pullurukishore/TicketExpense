'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft,
  IconDownload,
  IconFilter,
  IconCalendar,
  IconFileText,
  IconEye,
  IconUtensils,
  IconCar,
  IconBuilding,
  IconPackage,
} from '@/components/icons';
import ProofViewerModal from '@/components/ProofViewerModal';
import { extractAllProofs, resolveProofUrl } from '@/lib/proofUtils';
import { generateReportPdf } from '@/lib/reportsPdf';

const API_BASE = process.env.NEXT_PUBLIC_API_URL
  ? process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/?$/, '')
  : (typeof window !== 'undefined' && window.location.hostname !== 'localhost' ? '' : 'http://localhost:5000');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const STATUS_COLORS = {
  DRAFT: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
  PENDING: { bg: '#fef3c7', color: '#92400e', border: '#fde68a' },
  APPROVED: { bg: '#d1fae5', color: '#065f46', border: '#a7f3d0' },
  REJECTED: { bg: '#fee2e2', color: '#991b1b', border: '#fecaca' },
  PAID: { bg: '#dbeafe', color: '#1e40af', border: '#bfdbfe' },
  SETTLED: { bg: '#f0fdf4', color: '#166534', border: '#bbf7d0' },
};

// Helper: Extract all proof receipts from claim.receipts AND claim.items[].receiptUrl
function extractAllReceipts(claim) {
  if (!claim) return [];
  const set = new Set();

  const addUrls = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach((u) => {
        if (typeof u === 'string') {
          u.split(',').forEach((s) => {
            const clean = s.trim();
            if (clean) set.add(clean);
          });
        } else if (u && u.url) {
          addUrls(u.url);
        }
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

// Helper: Resolve relative / absolute URL to full URL
function resolveReceiptUrl(url) {
  return resolveProofUrl(url);
}

// Helper: Check if file is image format
function isImageReceipt(url) {
  if (!url) return false;
  const str = String(url).toLowerCase();
  return (
    str.endsWith('.jpg') ||
    str.endsWith('.jpeg') ||
    str.endsWith('.png') ||
    str.endsWith('.webp') ||
    str.endsWith('.gif') ||
    str.endsWith('.svg') ||
    str.startsWith('data:image/') ||
    /\.(jpg|jpeg|png|webp|gif|svg)(\?.*)?$/i.test(str)
  );
}

// Helper: Check if file is PDF
function isPdfReceipt(url) {
  if (!url) return false;
  const str = String(url).toLowerCase();
  return str.endsWith('.pdf') || /\.pdf(\?.*)?$/i.test(str) || str.startsWith('data:application/pdf');
}

// Helper: Extract clean display file name
function getReceiptFileName(url, index = 0) {
  if (!url) return `Receipt_${index + 1}`;
  try {
    const clean = url.split('?')[0];
    const parts = clean.split('/');
    const last = parts[parts.length - 1];
    return decodeURIComponent(last) || `Receipt_${index + 1}`;
  } catch {
    return `Receipt_${index + 1}`;
  }
}

function ChevronLeft({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function ChevronRight({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export default function ReportsClient({ initialTab = 'monthly', standalone = false }) {
  const { user } = useAuth();
  const router = useRouter();

  // Current month state
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-indexed

  // Filters (Service Person only, not leads)
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  // PDF Export state (Kardex Brand Format)
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfSuccess, setPdfSuccess] = useState(false);

  // Transaction Ledger view filter: 'all' | 'claims' | 'advances'
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all');

  // Modal inspection states
  const [inspectClaim, setInspectClaim] = useState(null);
  const [inspectAdvance, setInspectAdvance] = useState(null);
  const [copyToast, setCopyToast] = useState(null);

  // Best-in-class unified Proof Viewer Modal state
  const [proofViewer, setProofViewer] = useState({
    open: false,
    proofs: [],
    index: 0,
    title: '',
    subtitle: '',
    onViewDetails: null,
  });

  // Handle Escape key to close modals or lightbox
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (proofViewer.open) {
          setProofViewer({ open: false, proofs: [], index: 0, title: '', subtitle: '', onViewDetails: null });
        } else if (inspectClaim) {
          setInspectClaim(null);
        } else if (inspectAdvance) {
          setInspectAdvance(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [proofViewer.open, inspectClaim, inspectAdvance]);

  // Data states
  const [loading, setLoading] = useState(initialTab === 'monthly');
  const [error, setError] = useState(null);
  const [reportData, setReportData] = useState(null);

  // Top-level tab: 'monthly' | 'poso'
  const [activeTab, setActiveTab] = useState(initialTab);

  // Slide-Over Inspection Drawer state
  const [drawerClaim, setDrawerClaim] = useState(null);

  // Spend category filter toggle
  const [posoCatFilter, setPosoCatFilter] = useState(null);

  // PO / SO Project Costing Report States
  const [posoData, setPosoData] = useState(null);
  const [posoLoading, setPosoLoading] = useState(false);
  const [posoError, setPosoError] = useState(null);
  const [posoViewMode, setPosoViewMode] = useState('grouped'); // 'grouped' (default combined) | 'itemized' (flat claims)
  const [collapsedPos, setCollapsedPos] = useState({});
  const [posoActivePo, setPosoActivePo] = useState(null);
  const [selectedPoDetail, setSelectedPoDetail] = useState(null); // When set to a poSoNo, renders dedicated detailed view page
  const [posoDatePreset, setPosoDatePreset] = useState('all');
  const [posoSortBy, setPosoSortBy] = useState('totalAmount');
  const [posoSortDir, setPosoSortDir] = useState('desc');

  const togglePosoSort = (field) => {
    if (posoSortBy === field) {
      setPosoSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setPosoSortBy(field);
      setPosoSortDir(field === 'poSoNo' ? 'asc' : 'desc');
    }
  };

  const [posoFilter, setPosoFilter] = useState({
    poSoNo: '',
    customer: '',
    userId: '',
    leadId: '',
    zone: '',
    from: '',
    to: '',
    status: '',
    source: '',
    search: '',
  });

  const fetchPoSoReport = async () => {
    setPosoLoading(true);
    setPosoError(null);
    try {
      const params = new URLSearchParams();
      if (posoFilter.poSoNo) params.append('poSoNo', posoFilter.poSoNo);
      if (posoFilter.customer) params.append('customer', posoFilter.customer);
      if (posoFilter.userId) params.append('userId', posoFilter.userId);
      if (posoFilter.leadId) params.append('leadId', posoFilter.leadId);
      if (posoFilter.zone) params.append('zone', posoFilter.zone);
      if (posoFilter.from) params.append('from', posoFilter.from);
      if (posoFilter.to) params.append('to', posoFilter.to);
      if (posoFilter.status) params.append('status', posoFilter.status);

      const res = await api.get(`/expense-reports/poso-costing?${params.toString()}`);
      setPosoData(res.data);
    } catch (err) {
      console.error('Fetch PO/SO report error:', err);
      setPosoError(err?.response?.data?.error || 'Failed to load PO/SO Costing Report');
    } finally {
      setPosoLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'poso') {
      fetchPoSoReport();
    }
  }, [
    activeTab,
    posoFilter.poSoNo,
    posoFilter.customer,
    posoFilter.userId,
    posoFilter.leadId,
    posoFilter.zone,
    posoFilter.from,
    posoFilter.to,
    posoFilter.status,
  ]);

  const handleExportPoSoCSV = () => {
    const params = new URLSearchParams();
    if (posoFilter.poSoNo) params.append('poSoNo', posoFilter.poSoNo);
    if (posoFilter.customer) params.append('customer', posoFilter.customer);
    if (posoFilter.userId) params.append('userId', posoFilter.userId);
    if (posoFilter.leadId) params.append('leadId', posoFilter.leadId);
    if (posoFilter.zone) params.append('zone', posoFilter.zone);
    if (posoFilter.from) params.append('from', posoFilter.from);
    if (posoFilter.to) params.append('to', posoFilter.to);
    if (posoFilter.status) params.append('status', posoFilter.status);

    const token = typeof window !== 'undefined' ? localStorage.getItem('raydoo_token') : '';
    const url = `${API_BASE}/api/reports/poso-costing/export?${params.toString()}`;

    fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        const safeName = posoFilter.poSoNo ? posoFilter.poSoNo.replace(/[^a-zA-Z0-9_-]/g, '_') : 'All_PO_SO';
        a.download = `Kardex_POSO_Costing_${safeName}_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(downloadUrl);
      })
      .catch((err) => {
        console.error('Export download error:', err);
        alert('Failed to download PO/SO Costing CSV report.');
      });
  };

  const handleDatePreset = (preset) => {
    setPosoDatePreset(preset);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    if (preset === 'all') {
      setPosoFilter((prev) => ({ ...prev, from: '', to: '' }));
    } else if (preset === 'thisMonth') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
      setPosoFilter((prev) => ({ ...prev, from: firstDay, to: todayStr }));
    } else if (preset === '30days') {
      const past30 = new Date(today);
      past30.setDate(past30.getDate() - 30);
      setPosoFilter((prev) => ({ ...prev, from: past30.toISOString().split('T')[0], to: todayStr }));
    } else if (preset === '90days') {
      const past90 = new Date(today);
      past90.setDate(past90.getDate() - 90);
      setPosoFilter((prev) => ({ ...prev, from: past90.toISOString().split('T')[0], to: todayStr }));
    }
  };

  const handleResetPoSoFilters = () => {
    setPosoActivePo(null);
    setPosoCatFilter(null);
    setPosoDatePreset('all');
    setPosoFilter({
      poSoNo: '',
      customer: '',
      userId: '',
      leadId: '',
      zone: '',
      from: '',
      to: '',
      status: '',
      source: '',
      search: '',
    });
  };

  const isAdmin = user?.role === 'ADMIN';
  const isLead = user?.role === 'LEAD' || user?.role === 'ZONE_MANAGER' || user?.role === 'ZONE_USER';

  const monthStr = `${year}-${String(month).padStart(2, '0')}`;

  const goToPrevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToCurrentMonth = () => {
    const today = new Date();
    setYear(today.getFullYear());
    setMonth(today.getMonth() + 1);
  };

  // Fetch report data
  const fetchReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.append('month', monthStr);
      if (selectedUser) params.append('userId', selectedUser);
      if (selectedStatus) params.append('status', selectedStatus);

      const res = await api.get(`/reports/monthly?${params.toString()}`);
      setReportData(res.data);
    } catch (err) {
      console.error('Fetch report error:', err);
      setError(err?.response?.data?.error || 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'monthly') {
      fetchReport();
    }
  }, [activeTab, monthStr, selectedUser, selectedStatus]);

  // Export handlers
  const handleExportCSV = () => {
    const params = new URLSearchParams();
    params.append('month', monthStr);
    if (selectedUser) params.append('userId', selectedUser);
    if (selectedStatus) params.append('status', selectedStatus);

    const token = typeof window !== 'undefined' ? localStorage.getItem('raydoo_token') : '';
    const url = `${API_BASE}/api/reports/export/unified?${params.toString()}`;

    fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `raydoo-report-${monthStr}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(downloadUrl);
      })
      .catch((err) => {
        console.error('Export download error:', err);
        alert('Failed to download report.');
      });
  };

  const handlePrint = () => {
    window.print();
  };

  // Kardexremstar-format Executive PDF Export Handler
  const handleExportPDF = async () => {
    if (!reportData) return;
    setPdfGenerating(true);
    setPdfSuccess(false);
    try {
      await generateReportPdf({
        reportData,
        year,
        month,
        selectedUser,
        selectedStatus,
        servicePersons,
        activeServicePerson,
        combinedTransactions,
      });
      setPdfSuccess(true);
      setTimeout(() => setPdfSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to generate Kardex-format PDF report:', err);
      alert('Failed to generate PDF report: ' + (err?.message || 'Unknown error'));
    } finally {
      setPdfGenerating(false);
    }
  };

  // Core metrics
  const summary = reportData?.summary || {};
  const totalExpenses = summary.totalExpenses || 0;
  const totalAdvances = summary.totalAdvances || 0;
  const netBalance = summary.netBalance !== undefined ? summary.netBalance : totalExpenses - totalAdvances;
  const totalClaims = summary.totalClaims || 0;
  const totalAdvancesCount = summary.totalAdvanceCount || 0;
  const byCategory = summary.byCategory || { DA: 0, TRAVELLING: 0, ROOMS: 0, OTHERS: 0 };
  const claims = reportData?.claims || [];
  const advances = reportData?.advances || [];

  // Service Persons & Team Leads with claims/activity
  const servicePersons = useMemo(() => {
    return (reportData?.users || []).filter(
      (u) => !u.role || u.role === 'SERVICE_PERSON' || u.role === 'LEAD'
    );
  }, [reportData?.users]);

  // Employee breakdown: include Service Persons & Team Leads
  const servicePersonBreakdown = useMemo(() => {
    return (reportData?.employeeBreakdown || []).filter(
      (e) => !e.role || e.role === 'SERVICE_PERSON' || e.role === 'LEAD'
    );
  }, [reportData?.employeeBreakdown]);

  // Unified chronological transactions list (combining claims & advances)
  const combinedTransactions = useMemo(() => {
    const list = [];

    // Add claims
    if (ledgerTypeFilter === 'all' || ledgerTypeFilter === 'claims') {
      claims.forEach((c) => {
        const claimReceiptsList = extractAllReceipts(c);
        list.push({
          type: 'CLAIM',
          id: `claim-${c.id}`,
          rawId: c.id,
          date: c.claimDate,
          refNumber: c.claimNumber,
          personName: c.submitter?.name,
          personCode: c.submitter?.employeeCode,
          personZone: c.submitter?.zone || c.zone,
          personEmail: c.submitter?.email,
          personPhone: c.submitter?.phone,
          customer: c.customer,
          location: c.location,
          ticketNo: c.ticketNo,
          machineNo: c.machineNo,
          poSoNo: c.poSoNo,
          purpose: c.purpose,
          categorySummary: Object.entries(
            c.items?.reduce((acc, item) => {
              acc[item.category] = (acc[item.category] || 0) + item.amount;
              return acc;
            }, {}) || {}
          )
            .map(([cat, amt]) => `${cat}: ₹${amt.toLocaleString('en-IN')}`)
            .join(' · '),
          amount: c.totalAmount,
          status: c.status,
          receipts: claimReceiptsList,
          hasReceipts: claimReceiptsList.length > 0,
          rawItem: c,
        });
      });
    }

    // Add advances
    if (ledgerTypeFilter === 'all' || ledgerTypeFilter === 'advances') {
      advances.forEach((a) => {
        list.push({
          type: 'ADVANCE',
          id: `advance-${a.id}`,
          rawId: a.id,
          date: a.requestedDate,
          refNumber: a.advanceNumber,
          personName: a.requester?.name,
          personCode: a.requester?.employeeCode,
          personZone: a.requester?.zone,
          personEmail: a.requester?.email,
          personPhone: a.requester?.phone,
          customer: a.customer,
          location: a.location,
          ticketNo: a.ticketNo,
          machineNo: null,
          poSoNo: a.poSoNo,
          purpose: a.purpose,
          categorySummary: a.settledClaim ? `Settled vs ${a.settledClaim.claimNumber}` : 'Advance Request',
          amount: a.amount,
          status: a.status,
          receipts: [],
          hasReceipts: false,
          rawItem: a,
        });
      });
    }

    // Sort by date descending
    return list.sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [claims, advances, ledgerTypeFilter]);

  // Selected Service Person info (if filtered)
  const activeServicePerson = useMemo(() => {
    if (!selectedUser) return null;
    return servicePersons.find((u) => String(u.id) === String(selectedUser));
  }, [selectedUser, servicePersons]);

  // Filtered claims for PO / SO Project Costing View
  const posoFilteredClaims = useMemo(() => {
    if (!posoData?.claims) return [];
    let list = posoData.claims;

    if (posoActivePo) {
      list = list.filter((c) => {
        return c.poSoNo && c.poSoNo.trim().toLowerCase() === posoActivePo.toLowerCase();
      });
    }

    if (posoCatFilter) {
      list = list.filter((c) => (c.items || []).some((it) => (it.category || 'OTHERS') === posoCatFilter));
    }

    if (posoFilter.source) {
      list = list.filter((c) => (c.source || 'MANUAL') === posoFilter.source);
    }

    if (posoFilter.search && posoFilter.search.trim()) {
      const q = posoFilter.search.trim().toLowerCase();
      list = list.filter((c) => {
        const po = (c.poSoNo || '').toLowerCase();
        const claimNo = (c.claimNumber || '').toLowerCase();
        const cust = (c.customer || '').toLowerCase();
        const loc = (c.location || '').toLowerCase();
        const sp = (c.submitter?.name || '').toLowerCase();
        const code = (c.submitter?.employeeCode || '').toLowerCase();
        const tkt = (c.ticketNo || '').toLowerCase();
        const mach = (c.machineNo || '').toLowerCase();
        const purp = (c.purpose || '').toLowerCase();
        const itemsDesc = c.items?.map((it) => (it.description || '')).join(' ').toLowerCase() || '';

        return (
          po.includes(q) ||
          claimNo.includes(q) ||
          cust.includes(q) ||
          loc.includes(q) ||
          sp.includes(q) ||
          code.includes(q) ||
          tkt.includes(q) ||
          mach.includes(q) ||
          purp.includes(q) ||
          itemsDesc.includes(q)
        );
      });
    }

    return list;
  }, [posoData?.claims, posoActivePo, posoFilter.search, posoFilter.source, posoCatFilter]);

  // Dynamic live statistics for filtered PO / SO claims
  const posoActiveStats = useMemo(() => {
    const list = posoFilteredClaims;
    const totalAmount = list.reduce((s, c) => s + (c.totalAmount || 0), 0);
    const uniqueOrders = new Set();
    const uniqueTechs = new Set();
    const catTotals = { TRAVELLING: 0, DA: 0, ROOMS: 0, OTHERS: 0 };

    list.forEach((c) => {
      const po = c.poSoNo && c.poSoNo.trim() ? c.poSoNo.trim() : 'Unassigned';
      uniqueOrders.add(po);
      if (c.submitter?.name) uniqueTechs.add(c.submitter.name);
      (c.items || []).forEach((it) => {
        const cat = it.category || 'OTHERS';
        catTotals[cat] = (catTotals[cat] || 0) + (it.amount || 0);
      });
    });

    return {
      totalAmount,
      claimsCount: list.length,
      ordersCount: uniqueOrders.size,
      techsCount: uniqueTechs.size,
      catTotals,
    };
  }, [posoFilteredClaims]);

  // Group filtered claims by PO / SO Number so all expenses for the same PO/SO are combined
  const posoGroupedOrders = useMemo(() => {
    if (!posoFilteredClaims || posoFilteredClaims.length === 0) return [];
    const map = {};

    posoFilteredClaims.forEach((c) => {
      const poKey = c.poSoNo?.trim() || 'Unassigned';
      if (!map[poKey]) {
        map[poKey] = {
          poSoNo: poKey,
          totalAmount: 0,
          claimsCount: 0,
          itemsCount: 0,
          hasExcelImport: false,
          customers: new Set(),
          locations: new Set(),
          servicePersons: new Map(),
          zones: new Set(),
          categories: { TRAVELLING: 0, DA: 0, ROOMS: 0, OTHERS: 0 },
          earliestDate: null,
          latestDate: null,
          claims: [],
        };
      }
      const grp = map[poKey];
      const amt = parseFloat(c.totalAmount) || 0;
      grp.totalAmount += amt;
      grp.claimsCount += 1;
      grp.itemsCount += (c.items?.length || 0);
      if (c.source === 'EXCEL_IMPORT') grp.hasExcelImport = true;
      if (c.customer) grp.customers.add(c.customer);
      if (c.location) grp.locations.add(c.location);
      const z = c.zone || c.submitter?.zone;
      if (z) grp.zones.add(z);

      if (c.submitter) {
        grp.servicePersons.set(c.submitter.id || c.submitter.name, {
          name: c.submitter.name,
          employeeCode: c.submitter.employeeCode,
          zone: c.submitter.zone,
        });
      }

      const cDate = new Date(c.claimDate);
      if (!grp.earliestDate || cDate < new Date(grp.earliestDate)) grp.earliestDate = c.claimDate;
      if (!grp.latestDate || cDate > new Date(grp.latestDate)) grp.latestDate = c.claimDate;

      (c.items || []).forEach((it) => {
        const cat = it.category || 'OTHERS';
        grp.categories[cat] = (grp.categories[cat] || 0) + (parseFloat(it.amount) || 0);
      });

      grp.claims.push(c);
    });

    return Object.values(map).map((grp) => ({
      ...grp,
      customers: Array.from(grp.customers),
      locations: Array.from(grp.locations),
      zones: Array.from(grp.zones),
      servicePersons: Array.from(grp.servicePersons.values()),
      claims: grp.claims.sort((a, b) => new Date(b.claimDate) - new Date(a.claimDate)),
    })).sort((a, b) => {
      const dir = posoSortDir === 'asc' ? 1 : -1;
      if (posoSortBy === 'poSoNo') {
        return a.poSoNo.localeCompare(b.poSoNo) * dir;
      }
      if (posoSortBy === 'claimsCount') {
        return (a.claimsCount - b.claimsCount) * dir;
      }
      if (posoSortBy === 'latestDate') {
        return (new Date(a.latestDate || 0) - new Date(b.latestDate || 0)) * dir;
      }
      return (a.totalAmount - b.totalAmount) * dir;
    });
  }, [posoFilteredClaims, posoSortBy, posoSortDir]);

  // Active PO group when viewing dedicated detailed view page
  const currentPoGroup = useMemo(() => {
    if (!selectedPoDetail) return null;
    return posoGroupedOrders.find((grp) => grp.poSoNo === selectedPoDetail) || null;
  }, [selectedPoDetail, posoGroupedOrders]);

  // Dedicated single PO statement CSV export
  const handleExportSinglePoCSV = (grp) => {
    if (!grp || !grp.claims) return;
    const headers = [
      'Claim Number',
      'Claim Date',
      'PO / SO Number',
      'Customer',
      'Location',
      'Engineer',
      'Employee Code',
      'Zone',
      'Purpose',
      'Ticket No',
      'Machine No',
      'Travel (INR)',
      'DA (INR)',
      'Room (INR)',
      'Others (INR)',
      'Total Amount (INR)',
      'Status',
    ];
    const rows = grp.claims.map((c) => {
      const cats = { TRAVELLING: 0, DA: 0, ROOMS: 0, OTHERS: 0 };
      (c.items || []).forEach((it) => {
        const cat = it.category || 'OTHERS';
        cats[cat] = (cats[cat] || 0) + (parseFloat(it.amount) || 0);
      });
      return [
        `"${c.claimNumber || ''}"`,
        `"${new Date(c.claimDate).toLocaleDateString('en-IN')}"`,
        `"${c.poSoNo || ''}"`,
        `"${(c.customer || '').replace(/"/g, '""')}"`,
        `"${(c.location || '').replace(/"/g, '""')}"`,
        `"${(c.submitter?.name || '').replace(/"/g, '""')}"`,
        `"${c.submitter?.employeeCode || ''}"`,
        `"${c.zone || c.submitter?.zone || ''}"`,
        `"${(c.purpose || '').replace(/"/g, '""')}"`,
        `"${c.ticketNo || ''}"`,
        `"${c.machineNo || ''}"`,
        cats.TRAVELLING,
        cats.DA,
        cats.ROOMS,
        cats.OTHERS,
        c.totalAmount || 0,
        `"${c.status || ''}"`,
      ];
    });
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safePo = (grp.poSoNo || 'PO').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `Kardex_PO_${safePo}_Statement_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Helpers to control accordion expand / collapse for PO groups
  const isPoExpanded = (poNo) => collapsedPos[poNo] !== true;

  const togglePoExpanded = (poNo) => {
    setCollapsedPos((prev) => ({
      ...prev,
      [poNo]: isPoExpanded(poNo) ? true : false,
    }));
  };

  const expandAllPos = () => {
    setCollapsedPos({});
  };

  const collapseAllPos = () => {
    const allCol = {};
    posoGroupedOrders.forEach((grp) => {
      allCol[grp.poSoNo] = true;
    });
    setCollapsedPos(allCol);
  };

  return (
    <div className={styles.reportPage}>
      {/* ==================== 1. TOP EXECUTIVE CONTROL BAR ==================== */}
      <div className={styles.executiveHeader}>
        <div className={styles.executiveHeaderLeft}>
          <h1>
            <span>{activeTab === 'poso' ? '🏷️' : '📅'}</span>{' '}
            {standalone
              ? activeTab === 'poso'
                ? 'PO / SO Project Costing'
                : 'Monthly Consolidation Report'
              : 'Reports & Costing Intelligence'}
          </h1>
          <p>
            {standalone
              ? activeTab === 'poso'
                ? 'Order-wise & project-wise expense intelligence across service engineers and Team Lead imports'
                : 'Monthly consolidation, daily expense & advance calendar, and technician settlement balances'
              : 'Executive expense audits, PO/SO project costing, and technician settlement balances'}
          </p>
        </div>

        {/* View Switcher Segmented Pills (shown only when not in standalone route mode) */}
        {!standalone && (
          <div className={styles.segmentedTabGroup}>
            <button
              type="button"
              className={`${styles.segmentedTabBtn} ${activeTab === 'monthly' ? styles.segmentedTabBtnActive : ''}`}
              onClick={() => setActiveTab('monthly')}
            >
              <span>📅</span> Monthly Consolidation
            </button>
            <button
              type="button"
              className={`${styles.segmentedTabBtn} ${activeTab === 'poso' ? styles.segmentedTabBtnActive : ''}`}
              onClick={() => setActiveTab('poso')}
            >
              <span>🏷️</span> PO / SO Costing
              {posoActiveStats?.totalAmount > 0 && (
                <span className={styles.segmentedTabBadge}>
                  ₹{posoActiveStats.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Right Actions */}
        <div className={styles.executiveActions}>
          {activeTab !== 'poso' && (
            <div className={styles.monthNav} style={{ height: 36, padding: '2px 4px' }}>
              <button
                className={styles.monthNavBtn}
                onClick={goToPrevMonth}
                title="Previous Month"
                style={{ width: 28, height: 28 }}
              >
                <ChevronLeft size={14} />
              </button>
              <span className={styles.monthLabel} style={{ minWidth: 100, fontSize: 12 }}>
                {MONTH_NAMES[month - 1]} {year}
              </span>
              <button
                className={styles.monthNavBtn}
                onClick={goToNextMonth}
                title="Next Month"
                style={{ width: 28, height: 28 }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}

          <button
            type="button"
            className={styles.btnSecondary}
            onClick={activeTab === 'poso' ? handleExportPoSoCSV : handleExportCSV}
            title="Export to Excel CSV"
            style={{ height: 36, fontSize: 12.5 }}
          >
            <span>📥</span> Export CSV
          </button>
          {activeTab !== 'poso' && (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={handleExportPDF}
              disabled={pdfGenerating || loading || !reportData}
              title="Export Kardex Executive PDF"
              style={{ height: 36, fontSize: 12.5 }}
            >
              <span>📄</span> {pdfGenerating ? 'Generating...' : pdfSuccess ? 'Downloaded!' : 'Export PDF'}
            </button>
          )}
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={handlePrint}
            title="Print Report"
            style={{ height: 36, fontSize: 12.5 }}
          >
            <span>🖨️</span> Print
          </button>
        </div>
      </div>

      {/* ==================== MONTHLY FINANCIAL RECONCILIATION VIEW ==================== */}
      {activeTab === 'monthly' && (
        <>

      {/* ==================== GLOBAL FILTERS BAR ==================== */}
      <div className={styles.filterBar}>
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>
            <IconFilter size={13} />
            Filters:
          </span>

          {/* Service Person Filter (Admin & Lead) - Strictly Service Persons, NOT Leads */}
          {(isAdmin || isLead) && (
            <select
              className={styles.filterSelect}
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
            >
              <option value="">All Team & Service Persons ({servicePersons.length})</option>
              {servicePersons.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name}{sp.role === 'LEAD' ? ' (Team Lead)' : ''}
                </option>
              ))}
            </select>
          )}

          {/* Status Filter */}
          <select
            className={styles.filterSelect}
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="APPROVED">Approved Only</option>
            <option value="PENDING">Pending Only</option>
            <option value="PAID">Paid Only</option>
            <option value="SETTLED">Settled Only</option>
            <option value="REJECTED">Rejected Only</option>
          </select>

          {/* Active Filter Chips */}
          {(selectedUser || selectedStatus) && (
            <div className={styles.activeFilterBadge}>
              <span>Active Filter: {activeServicePerson ? activeServicePerson.name : selectedStatus}</span>
              <button
                className={styles.clearFilterBtn}
                onClick={() => {
                  setSelectedUser('');
                  setSelectedStatus('');
                }}
                title="Reset filters"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        <div className={styles.filterGroup}>
          <span style={{ fontSize: '13px', color: '#64748b' }}>
            <strong>{totalClaims}</strong> approved claims · <strong>{totalAdvancesCount}</strong> advances
            {Boolean(summary.pendingClaimsCount) && (
              <span style={{ color: '#d97706', fontWeight: 600, marginLeft: '6px' }}>
                · ⏳ {summary.pendingClaimsCount} pending approval
              </span>
            )}
          </span>
        </div>
      </div>

      {/* ==================== EXECUTIVE RECONCILIATION SUMMARY (ALL IN ONE) ==================== */}
      <div className={styles.heroReconCard}>
        <div className={styles.heroReconHeader}>
          <div>
            <div className={styles.heroReconTitle}>
              <span>⚖️</span>
              <span>
                {activeServicePerson
                  ? `${activeServicePerson.name}'s Statement — ${MONTH_NAMES[month - 1]} ${year}`
                  : `Monthly Financial Reconciliation — ${MONTH_NAMES[month - 1]} ${year}`}
              </span>
            </div>
            <div className={styles.heroReconSubtitle}>
              Total approved site expenses claimed vs advances received for {MONTH_NAMES[month - 1]} {year}
            </div>
          </div>

          <div>
            {netBalance > 0 && (
              <span className={`${styles.statusPill} ${styles.statusPillDue}`} style={{ fontSize: '13px', padding: '6px 14px' }}>
                🟢 Company Owes Service Person: ₹{netBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (Reimbursement Due)
              </span>
            )}
            {netBalance < 0 && (
              <span className={`${styles.statusPill} ${styles.statusPillReturn}`} style={{ fontSize: '13px', padding: '6px 14px' }}>
                🟠 Service Person Owes Company: ₹{Math.abs(netBalance).toLocaleString('en-IN', { maximumFractionDigits: 2 })} (Advance Return Due)
              </span>
            )}
            {netBalance === 0 && (
              <span className={`${styles.statusPill} ${styles.statusPillSettled}`} style={{ fontSize: '13px', padding: '6px 14px' }}>
                🔵 Fully Balanced & Settled (₹0)
              </span>
            )}
          </div>
        </div>

        {/* 3 Prominent KPI Cards */}
        <div className={styles.reconGrid} style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {/* 1. Total Expenses */}
          <div className={`${styles.kpiCard} ${styles.kpiCardExpense}`}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>
                <span>💳</span> Total Expenses (Approved)
              </span>
              <span className={`${styles.kpiBadge} ${styles.kpiBadgePurple}`}>
                {totalClaims} Claims
              </span>
            </div>
            <div className={styles.kpiValue}>
              ₹{totalExpenses.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <div className={styles.kpiSub}>
              <span>Approved service visits & travel</span>
              {Boolean(summary.pendingExpenses > 0) && (
                <div style={{ marginTop: '4px', fontSize: '11px', color: '#b45309', fontWeight: 600 }}>
                  ⏳ +₹{summary.pendingExpenses.toLocaleString('en-IN', { maximumFractionDigits: 2 })} pending approval ({summary.pendingClaimsCount || 0} claims)
                </div>
              )}
            </div>
          </div>

          {/* 2. Total Advances */}
          <div className={`${styles.kpiCard} ${styles.kpiCardAdvance}`}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>
                <span>💰</span> Total Advances (Disbursed)
              </span>
              <span className={`${styles.kpiBadge} ${styles.kpiBadgeGreen}`}>
                {totalAdvancesCount} Advances
              </span>
            </div>
            <div className={styles.kpiValue}>
              ₹{totalAdvances.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <div className={styles.kpiSub}>
              <span>{summary.settledAdvanceCount || 0} Settled · {summary.paidAdvanceCount || 0} Paid</span>
              {Boolean(summary.pendingAdvances > 0) && (
                <div style={{ marginTop: '4px', fontSize: '11px', color: '#b45309', fontWeight: 600 }}>
                  ⏳ +₹{summary.pendingAdvances.toLocaleString('en-IN', { maximumFractionDigits: 2 })} pending request ({summary.pendingAdvancesCount || 0})
                </div>
              )}
            </div>
          </div>

          {/* 3. Net Settlement Balance */}
          <div className={`${styles.kpiCard} ${netBalance >= 0 ? styles.kpiCardNetPositive : styles.kpiCardNetNegative}`}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>
                <span>⚖️</span> Net Settlement Position
              </span>
              <span className={`${styles.kpiBadge} ${netBalance >= 0 ? styles.kpiBadgeBlue : styles.kpiBadgeAmber}`}>
                {netBalance >= 0 ? 'To Reimburse' : 'Return Due'}
              </span>
            </div>
            <div className={styles.kpiValue} style={{ color: netBalance >= 0 ? '#1d4ed8' : '#b45309' }}>
              {netBalance >= 0 ? '+' : '-'}₹{Math.abs(netBalance).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <div className={styles.kpiSub}>
              {netBalance >= 0
                ? 'Company owes Service Person (Reimbursement payable)'
                : 'Service Person owes Company (Advance return due)'}
            </div>
          </div>
        </div>

        {/* Expense Category Split Strip */}
        <div className={styles.categoryStrip}>
          <span className={styles.categoryStripTitle}>Category Breakdown (Approved):</span>
          <div className={`${styles.catPill} ${styles.catPillDA}`}>
            <span>🍽️ DA:</span>
            <strong>₹{(byCategory.DA || 0).toLocaleString('en-IN')}</strong>
          </div>
          <div className={`${styles.catPill} ${styles.catPillTravel}`}>
            <span>🚗 Travel:</span>
            <strong>₹{(byCategory.TRAVELLING || 0).toLocaleString('en-IN')}</strong>
          </div>
          <div className={`${styles.catPill} ${styles.catPillRooms}`}>
            <span>🏨 Rooms:</span>
            <strong>₹{(byCategory.ROOMS || 0).toLocaleString('en-IN')}</strong>
          </div>
          <div className={`${styles.catPill} ${styles.catPillOthers}`}>
            <span>📦 Others:</span>
            <strong>₹{(byCategory.OTHERS || 0).toLocaleString('en-IN')}</strong>
          </div>
        </div>
      </div>

      {/* ==================== SERVICE PERSON RECONCILIATION TABLE (ADMIN & LEAD ONLY) ==================== */}
      {(isAdmin || isLead) && servicePersonBreakdown.length > 0 && (
        <div className={styles.sectionCard}>
          <div className={styles.sectionHeader}>
            <div>
              <div className={styles.sectionTitle}>
                <span>👥</span>
                <span>Service Persons Monthly Reconciliation — {MONTH_NAMES[month - 1]} {year}</span>
              </div>
              <div className={styles.sectionSubtitle}>
                Individual balance sheet for each field service person (excludes leads and managers)
              </div>
            </div>

            <div className={styles.sectionActions}>
              <span style={{ fontSize: '13px', color: '#64748b' }}>
                {servicePersonBreakdown.length} Service Person{servicePersonBreakdown.length > 1 ? 's' : ''}
              </span>
            </div>
          </div>

          <div className={styles.tableScrollWrap}>
            <table className={styles.modernTable}>
              <colgroup>
                <col style={{ width: '27%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '8%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Service Person</th>
                  <th className={styles.thRight}>Approved Claims</th>
                  <th className={styles.thRight}>Advances Disbursed</th>
                  <th className={styles.thRight}>Net Settlement Position</th>
                  <th className={styles.thRight}>Pending Approval</th>
                  <th className={styles.thCenter}>Action</th>
                </tr>
              </thead>
              <tbody>
                {servicePersonBreakdown.map((sp) => {
                  const spNet = sp.expenseAmount - sp.advanceAmount;
                  const isFiltered = String(selectedUser) === String(sp.id);

                  return (
                    <tr
                      key={sp.id}
                      style={{ background: isFiltered ? '#f0fdf4' : undefined }}
                    >
                      <td>
                        <div className={styles.empUserCell}>
                          <div className={styles.empAvatar}>
                            {sp.name ? sp.name.charAt(0).toUpperCase() : 'S'}
                          </div>
                          <div style={{ minWidth: 0, overflow: 'hidden' }}>
                            <div className={styles.empName}>{sp.name}</div>
                          </div>
                        </div>
                      </td>

                      <td className={styles.tdRight}>
                        <div className={styles.amountExpense}>
                          ₹{sp.expenseAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </div>
                        <span className={styles.empCountSub}>
                          {sp.expenseCount} claim{sp.expenseCount > 1 ? 's' : ''}
                        </span>
                      </td>

                      <td className={styles.tdRight}>
                        <div className={styles.amountAdvance}>
                          ₹{sp.advanceAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </div>
                        <span className={styles.empCountSub}>
                          {sp.advanceCount} advance{sp.advanceCount > 1 ? 's' : ''}
                        </span>
                      </td>

                      <td className={styles.tdRight}>
                        <div className={spNet > 0 ? styles.amountNetPositive : spNet < 0 ? styles.amountNetNegative : styles.amountNetZero}>
                          {spNet >= 0 ? '+' : ''}₹{spNet.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </div>
                        <div style={{ marginTop: '3px' }}>
                          {spNet > 0 && (
                            <span className={`${styles.statusPill} ${styles.statusPillDue}`}>
                              Reimburse Due
                            </span>
                          )}
                          {spNet < 0 && (
                            <span className={`${styles.statusPill} ${styles.statusPillReturn}`}>
                              Return Due
                            </span>
                          )}
                          {spNet === 0 && (
                            <span className={`${styles.statusPill} ${styles.statusPillSettled}`}>
                              Balanced
                            </span>
                          )}
                        </div>
                      </td>

                      <td className={styles.tdRight} style={{ fontSize: '12px' }}>
                        {sp.pendingExpenseAmount > 0 ? (
                          <div>
                            <span style={{ color: '#d97706', fontWeight: 700 }}>
                              ₹{sp.pendingExpenseAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </span>
                            <span className={styles.empCountSub} style={{ color: '#b45309' }}>
                              ({sp.pendingExpenseCount} claim{sp.pendingExpenseCount > 1 ? 's' : ''})
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>

                      <td className={styles.tdCenter}>
                        <button
                          className={styles.rowViewBtn}
                          onClick={() => {
                            if (isFiltered) {
                              setSelectedUser('');
                            } else {
                              setSelectedUser(String(sp.id));
                            }
                          }}
                        >
                          {isFiltered ? 'Show All' : 'Filter'}
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {/* Totals Row */}
                <tr className={styles.tableTotalRow}>
                  <td>TOTAL ({servicePersonBreakdown.length} Service Persons)</td>
                  <td className={styles.tdRight}>
                    <div className={styles.amountExpense}>
                      ₹{totalExpenses.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    <span className={styles.empCountSub}>{totalClaims} claims</span>
                  </td>
                  <td className={styles.tdRight}>
                    <div className={styles.amountAdvance}>
                      ₹{totalAdvances.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    <span className={styles.empCountSub}>{totalAdvancesCount} advances</span>
                  </td>
                  <td className={styles.tdRight}>
                    <div className={netBalance >= 0 ? styles.amountNetPositive : styles.amountNetNegative}>
                      {netBalance >= 0 ? '+' : ''}₹{netBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    <span className={styles.empCountSub} style={{ fontWeight: 700 }}>
                      {netBalance >= 0 ? 'Total Payable' : 'Total Returnable'}
                    </span>
                  </td>
                  <td className={styles.tdRight} style={{ fontSize: '12px', color: '#d97706', fontWeight: 700 }}>
                    {summary.pendingExpenses > 0 ? (
                      <div>
                        ₹{summary.pendingExpenses.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        <span className={styles.empCountSub} style={{ color: '#b45309' }}>
                          ({summary.pendingClaimsCount || 0} claims)
                        </span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className={styles.tdCenter}>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== DETAILED TRANSACTION & SITE VISITS LEDGER ("DETAILY") ==================== */}
      <div className={styles.sectionCard}>
        <div className={styles.ledgersHeaderRow}>
          <div>
            <div className={styles.sectionTitle}>
              <span>📑</span>
              <span>Detailed Monthly Activity Ledger — {MONTH_NAMES[month - 1]} {year}</span>
            </div>
            <div className={styles.sectionSubtitle}>
              Comprehensive list of all site visit expense claims and advances with Kardex site, ticket and machine details
            </div>
          </div>

          {/* Quick Filter: All | Claims | Advances */}
          <div className={styles.viewToggleGroup}>
            <button
              className={`${styles.viewToggleBtn} ${ledgerTypeFilter === 'all' ? styles.viewToggleBtnActive : ''}`}
              onClick={() => setLedgerTypeFilter('all')}
            >
              All Entries ({claims.length + advances.length})
            </button>
            <button
              className={`${styles.viewToggleBtn} ${ledgerTypeFilter === 'claims' ? styles.viewToggleBtnActive : ''}`}
              onClick={() => setLedgerTypeFilter('claims')}
            >
              Claims ({claims.length})
            </button>
            <button
              className={`${styles.viewToggleBtn} ${ledgerTypeFilter === 'advances' ? styles.viewToggleBtnActive : ''}`}
              onClick={() => setLedgerTypeFilter('advances')}
            >
              Advances ({advances.length})
            </button>
          </div>
        </div>

        {/* Unified Table (100% Single View, Zero Side Scroll) */}
        <div className={styles.tableScrollWrap}>
          <table className={styles.modernTable}>
            <colgroup>
              <col style={{ width: '9%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>Date & Type</th>
                <th>Reference & Person</th>
                <th>Customer & Site</th>
                <th>PO / SO No</th>
                <th>Ticket / Machine</th>
                <th>Purpose & Breakdown</th>
                <th className={styles.thRight}>Amount (₹)</th>
                <th className={styles.thCenter}>Status</th>
                <th className={styles.thCenter}>Proof & Action</th>
              </tr>
            </thead>
            <tbody>
              {combinedTransactions.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', color: '#94a3b8', padding: '36px' }}>
                    No transactions found for {MONTH_NAMES[month - 1]} {year}
                  </td>
                </tr>
              ) : (
                combinedTransactions.map((tx) => {
                  const isClaim = tx.type === 'CLAIM';

                  return (
                    <tr
                      key={tx.id}
                      style={{ cursor: 'pointer' }}
                      title="Click row to view full details and proof"
                      onClick={() => {
                        if (isClaim) {
                          setInspectClaim(tx.rawItem);
                        } else {
                          setInspectAdvance(tx.rawItem);
                        }
                      }}
                    >
                      {/* Date & Type */}
                      <td>
                        <div className={styles.cellDate}>
                          {new Date(tx.date).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className={styles.cellTypeBadge}>
                          {isClaim ? (
                            <span className={`${styles.typePill} ${styles.typePillClaim}`}>
                              📋 Claim
                            </span>
                          ) : (
                            <span className={`${styles.typePill} ${styles.typePillAdvance}`}>
                              💰 Advance
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Reference & Person */}
                      <td>
                        <div className={styles.cellRefNumber}>#{tx.refNumber}</div>
                        <div className={styles.cellPersonRow} title={tx.personName}>
                          <span className={styles.cellPersonName}>{tx.personName}</span>
                        </div>
                      </td>

                      {/* Customer & Location */}
                      <td>
                        <div className={styles.cellCustomer} title={tx.customer || '—'}>
                          {tx.customer || '—'}
                        </div>
                        <div className={styles.cellLocation} title={tx.location || '—'}>
                          <span className={styles.locationPin}>📍</span>
                          <span className={styles.locationText}>{tx.location || '—'}</span>
                        </div>
                      </td>

                      {/* PO / SO No (Dedicated, prominent executive badge!) */}
                      <td>
                        {tx.poSoNo ? (
                          <div className={styles.cellPoBadge} title={`PO / SO No: ${tx.poSoNo}`}>
                            <span className={styles.cellPoIcon}>🏷️</span>
                            <span className={styles.cellPoVal}>{tx.poSoNo}</span>
                          </div>
                        ) : (
                          <span className={styles.cellMuted}>—</span>
                        )}
                      </td>

                      {/* Ticket / Machine (Clean, high-visibility tags) */}
                      <td>
                        {tx.ticketNo ? (
                          <div className={styles.cellTicketBadge} title={`Ticket: ${tx.ticketNo}`}>
                            🎫 {tx.ticketNo}
                          </div>
                        ) : null}
                        {tx.machineNo ? (
                          <div className={styles.cellMachineBadge} title={`Machine: ${tx.machineNo}`}>
                            ⚙️ {tx.machineNo}
                          </div>
                        ) : null}
                        {!tx.ticketNo && !tx.machineNo && (
                          <span className={styles.cellMuted}>—</span>
                        )}
                      </td>

                      {/* Purpose & Breakdown */}
                      <td>
                        <div className={styles.cellPurposeText} title={tx.purpose || tx.categorySummary || '—'}>
                          {tx.purpose || tx.categorySummary || '—'}
                        </div>
                        {tx.categorySummary && (
                          <div className={styles.cellCatSummary} title={tx.categorySummary}>
                            {tx.categorySummary}
                          </div>
                        )}
                      </td>

                      {/* Amount */}
                      <td className={styles.tdRight}>
                        <div className={isClaim ? styles.amountExpense : styles.amountAdvance} style={{ fontSize: '13.5px' }}>
                          ₹{tx.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </div>
                      </td>

                      {/* Status */}
                      <td className={styles.tdCenter}>
                        <span
                          className={styles.statusPill}
                          style={{
                            background: STATUS_COLORS[tx.status]?.bg,
                            color: STATUS_COLORS[tx.status]?.color,
                            border: `1px solid ${STATUS_COLORS[tx.status]?.border}`,
                          }}
                        >
                          {tx.status}
                        </span>
                      </td>

                      {/* Receipts & Action */}
                      <td className={styles.tdCenter}>
                        <div className={styles.proofActionWrap}>
                          {isClaim && tx.hasReceipts ? (
                            <button
                              type="button"
                              className={styles.proofPillBtn}
                              title={`Preview ${tx.receipts.length} attached receipt(s) in fullscreen`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const allProofs = extractAllProofs(tx.rawItem);
                                setProofViewer({
                                  open: true,
                                  proofs: allProofs,
                                  index: 0,
                                  title: `Claim #${tx.claimNo || tx.rawItem?.claimNumber} Proofs`,
                                  subtitle: `Submitted by ${tx.personName || tx.rawItem?.submitter?.name || 'Service Person'}`,
                                  onViewDetails: () => setInspectClaim(tx.rawItem),
                                });
                              }}
                            >
                              {isImageReceipt(tx.receipts[0]) && (
                                <img
                                  src={resolveReceiptUrl(tx.receipts[0])}
                                  alt="Proof thumb"
                                  className={styles.proofMiniThumb}
                                  onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                />
                              )}
                              <span>📎 {tx.receipts.length}</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            className={styles.rowViewBtn}
                            title="View all fields and details in popup"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isClaim) {
                                setInspectClaim(tx.rawItem);
                              } else {
                                setInspectAdvance(tx.rawItem);
                              }
                            }}
                          >
                            <span>👁️</span>
                            <span>View</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* ==================== 2. PO / SO PROJECT COSTING REPORT VIEW ==================== */}
      {activeTab === 'poso' && (
        <div className={styles.posoReportContainer}>
          {/* Smart Unified Filter Bar (Structured 2-Row) */}
          <div className={styles.smartFilterBar}>
            {/* Row 1: Search + Quick Date Presets + Custom Range + Clear */}
            <div className={styles.smartFilterTopRow}>
              <div className={styles.smartSearchBox}>
                <span>🔍</span>
                <input
                  type="text"
                  className={styles.smartSearchInput}
                  placeholder="Search PO/SO, claim #, ticket, machine, customer, person..."
                  value={posoFilter.search}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, search: e.target.value }))}
                />
                {posoFilter.search && (
                  <button
                    type="button"
                    onClick={() => setPosoFilter((prev) => ({ ...prev, search: '' }))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className={styles.dateRangeCluster}>
                <button
                  type="button"
                  className={`${styles.datePresetBtn} ${posoDatePreset === 'all' ? styles.datePresetBtnActive : ''}`}
                  onClick={() => handleDatePreset('all')}
                  style={{ height: 34, padding: '0 10px', fontSize: 12 }}
                >
                  All Time
                </button>
                <button
                  type="button"
                  className={`${styles.datePresetBtn} ${posoDatePreset === 'thisMonth' ? styles.datePresetBtnActive : ''}`}
                  onClick={() => handleDatePreset('thisMonth')}
                  style={{ height: 34, padding: '0 10px', fontSize: 12 }}
                >
                  This Month
                </button>
                <button
                  type="button"
                  className={`${styles.datePresetBtn} ${posoDatePreset === '30days' ? styles.datePresetBtnActive : ''}`}
                  onClick={() => handleDatePreset('30days')}
                  style={{ height: 34, padding: '0 10px', fontSize: 12 }}
                >
                  30 Days
                </button>

                <div className={styles.dateInputGroup}>
                  <span className={styles.dateInputLabel}>From</span>
                  <input
                    type="date"
                    className={styles.datePillInputCompact}
                    value={posoFilter.from}
                    onChange={(e) => {
                      setPosoDatePreset('custom');
                      setPosoFilter((prev) => ({ ...prev, from: e.target.value }));
                    }}
                  />
                </div>
                <div className={styles.dateInputGroup}>
                  <span className={styles.dateInputLabel}>To</span>
                  <input
                    type="date"
                    className={styles.datePillInputCompact}
                    value={posoFilter.to}
                    onChange={(e) => {
                      setPosoDatePreset('custom');
                      setPosoFilter((prev) => ({ ...prev, to: e.target.value }));
                    }}
                  />
                </div>

                {(posoFilter.poSoNo ||
                  posoFilter.customer ||
                  posoFilter.userId ||
                  posoFilter.leadId ||
                  posoFilter.zone ||
                  posoFilter.status ||
                  posoFilter.source ||
                  posoFilter.search ||
                  posoFilter.from ||
                  posoFilter.to ||
                  posoActivePo ||
                  posoCatFilter ||
                  posoDatePreset !== 'all') && (
                  <button
                    type="button"
                    className={styles.clearFilterPillBtn}
                    onClick={handleResetPoSoFilters}
                    title="Reset all filters"
                  >
                    ✕ Clear All
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Structured Filter Grid */}
            <div className={styles.filterPillsCluster}>
              {/* PO / SO Order Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.poSoNo ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.poSoNo}
                  onChange={(e) => {
                    setPosoActivePo(null);
                    setPosoFilter((prev) => ({ ...prev, poSoNo: e.target.value }));
                  }}
                >
                  <option value="">🏷️ PO / SO: All</option>
                  {(posoData?.filters?.poSoList || []).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              {/* Customer Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.customer ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.customer}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, customer: e.target.value }))}
                >
                  <option value="">🏢 Customer: All</option>
                  {(posoData?.filters?.customerList || []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Zone Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.zone ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.zone}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, zone: e.target.value }))}
                >
                  <option value="">📍 Zone: All</option>
                  {(posoData?.filters?.zones || ['Central', 'East', 'North', 'South', 'West']).map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              {/* Person Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.userId ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.userId}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, userId: e.target.value }))}
                >
                  <option value="">👤 Person: All</option>
                  {(posoData?.filters?.servicePersons || []).map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name}{sp.role === 'LEAD' ? ' (Lead)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Team Lead Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.leadId ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.leadId}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, leadId: e.target.value }))}
                >
                  <option value="">🛡️ Lead: All</option>
                  {(posoData?.filters?.leads || []).map((ld) => (
                    <option key={ld.id} value={ld.id}>
                      {ld.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Pill */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.status ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.status}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, status: e.target.value }))}
                >
                  <option value="">● Status: All</option>
                  <option value="APPROVED">Approved</option>
                  <option value="PENDING">Pending Review</option>
                  <option value="PAID">Paid</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>

              {/* Source Pill (Manual vs Excel Import) */}
              <div className={styles.filterPillWrapper}>
                <select
                  className={`${styles.filterPillSelect} ${posoFilter.source ? styles.filterPillSelectActive : ''}`}
                  value={posoFilter.source}
                  onChange={(e) => setPosoFilter((prev) => ({ ...prev, source: e.target.value }))}
                >
                  <option value="">📥 Source: All</option>
                  <option value="MANUAL">Service Person (Manual)</option>
                  <option value="EXCEL_IMPORT">Team Lead (Excel Import)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Active PO Drilldown Header */}
          {posoActivePo && (
            <div className={styles.activePoDrilldownBar}>
              <div className={styles.activePoText}>
                <span>🏷️</span>
                <span>
                  Filtering strictly for <strong>{posoActivePo}</strong> ({posoFilteredClaims.length} matching claims)
                </span>
              </div>
              <button
                type="button"
                className={styles.clearPoBtn}
                onClick={() => setPosoActivePo(null)}
              >
                ✕ Clear PO Filter
              </button>
            </div>
          )}

          {/* Executive Hero KPI Cards */}
          <div className={styles.heroKpiGrid}>
            <div className={`${styles.heroKpiCard} ${styles.heroKpiCardPrimary}`}>
              <div className={styles.heroKpiHeader}>
                <span className={styles.heroKpiLabel}>Total Expenditure</span>
                <span className={styles.heroKpiIcon}>💰</span>
              </div>
              <div className={styles.heroKpiVal}>
                ₹{posoActiveStats.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <div className={styles.heroKpiSub}>
                Across {posoActiveStats.claimsCount} site claims
              </div>
            </div>

            <div className={styles.heroKpiCard}>
              <div className={styles.heroKpiHeader}>
                <span className={styles.heroKpiLabel}>Active PO Orders</span>
                <span className={styles.heroKpiIcon}>🏷️</span>
              </div>
              <div className={styles.heroKpiVal}>
                {posoActiveStats.ordersCount}
              </div>
              <div className={styles.heroKpiSub}>
                Customer project work orders
              </div>
            </div>

            <div className={styles.heroKpiCard}>
              <div className={styles.heroKpiHeader}>
                <span className={styles.heroKpiLabel}>Engineers Deployed</span>
                <span className={styles.heroKpiIcon}>👷</span>
              </div>
              <div className={styles.heroKpiVal}>
                {posoActiveStats.techsCount}
              </div>
              <div className={styles.heroKpiSub}>
                Active field technicians
              </div>
            </div>

            <div className={styles.heroKpiCard}>
              <div className={styles.heroKpiHeader}>
                <span className={styles.heroKpiLabel}>Site Advances</span>
                <span className={styles.heroKpiIcon}>💳</span>
              </div>
              <div className={styles.heroKpiVal} style={{ color: '#047857' }}>
                ₹{(posoData?.summary?.totalAdvances || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <div className={styles.heroKpiSub}>
                {(posoData?.advances?.length || 0)} advance requests
              </div>
            </div>
          </div>

          {/* Interactive Category Segment Distribution Bar */}
          {posoActiveStats.totalAmount > 0 && (
            <div className={styles.interactiveCatCard}>
              <div className={styles.interactiveCatHeader}>
                <div className={styles.interactiveCatTitle}>
                  <span>📊</span>
                  <span>Spend Category Distribution</span>
                  {posoCatFilter && (
                    <span
                      style={{
                        fontSize: 11,
                        background: '#e0e7ff',
                        color: '#4338ca',
                        padding: '2px 8px',
                        borderRadius: 12,
                        fontWeight: 700,
                      }}
                    >
                      Filtered: {posoCatFilter} (Click to clear)
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                  Total: ₹{posoActiveStats.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </span>
              </div>

              <div className={styles.interactiveCatBar}>
                <div
                  className={styles.interactiveCatSegment}
                  style={{
                    width: `${(posoActiveStats.catTotals.TRAVELLING / posoActiveStats.totalAmount) * 100}%`,
                    background: '#6366f1',
                    opacity: posoCatFilter && posoCatFilter !== 'TRAVELLING' ? 0.35 : 1,
                  }}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'TRAVELLING' ? null : 'TRAVELLING'))}
                  title={`🚗 Travel: ₹${posoActiveStats.catTotals.TRAVELLING.toLocaleString('en-IN')}`}
                />
                <div
                  className={styles.interactiveCatSegment}
                  style={{
                    width: `${(posoActiveStats.catTotals.DA / posoActiveStats.totalAmount) * 100}%`,
                    background: '#10b981',
                    opacity: posoCatFilter && posoCatFilter !== 'DA' ? 0.35 : 1,
                  }}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'DA' ? null : 'DA'))}
                  title={`🍽️ Daily Allowance: ₹${posoActiveStats.catTotals.DA.toLocaleString('en-IN')}`}
                />
                <div
                  className={styles.interactiveCatSegment}
                  style={{
                    width: `${(posoActiveStats.catTotals.ROOMS / posoActiveStats.totalAmount) * 100}%`,
                    background: '#f59e0b',
                    opacity: posoCatFilter && posoCatFilter !== 'ROOMS' ? 0.35 : 1,
                  }}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'ROOMS' ? null : 'ROOMS'))}
                  title={`🏨 Rooms: ₹${posoActiveStats.catTotals.ROOMS.toLocaleString('en-IN')}`}
                />
                <div
                  className={styles.interactiveCatSegment}
                  style={{
                    width: `${(posoActiveStats.catTotals.OTHERS / posoActiveStats.totalAmount) * 100}%`,
                    background: '#8b5cf6',
                    opacity: posoCatFilter && posoCatFilter !== 'OTHERS' ? 0.35 : 1,
                  }}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'OTHERS' ? null : 'OTHERS'))}
                  title={`📦 Others: ₹${posoActiveStats.catTotals.OTHERS.toLocaleString('en-IN')}`}
                />
              </div>

              <div className={styles.interactiveCatLegend}>
                <div
                  className={styles.interactiveCatItem}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'TRAVELLING' ? null : 'TRAVELLING'))}
                  style={{
                    background: posoCatFilter === 'TRAVELLING' ? '#eef2ff' : 'transparent',
                    borderRadius: 8,
                  }}
                >
                  <span className={styles.catDot} style={{ background: '#6366f1' }} />
                  <span className={styles.catName}>🚗 Travel</span>
                  <span className={styles.catAmt}>
                    ₹{posoActiveStats.catTotals.TRAVELLING.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    <small style={{ color: '#64748b', marginLeft: 4 }}>
                      ({Math.round((posoActiveStats.catTotals.TRAVELLING / posoActiveStats.totalAmount) * 100) || 0}%)
                    </small>
                  </span>
                </div>

                <div
                  className={styles.interactiveCatItem}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'DA' ? null : 'DA'))}
                  style={{
                    background: posoCatFilter === 'DA' ? '#ecfdf5' : 'transparent',
                    borderRadius: 8,
                  }}
                >
                  <span className={styles.catDot} style={{ background: '#10b981' }} />
                  <span className={styles.catName}>🍽️ Daily Allowance</span>
                  <span className={styles.catAmt}>
                    ₹{posoActiveStats.catTotals.DA.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    <small style={{ color: '#64748b', marginLeft: 4 }}>
                      ({Math.round((posoActiveStats.catTotals.DA / posoActiveStats.totalAmount) * 100) || 0}%)
                    </small>
                  </span>
                </div>

                <div
                  className={styles.interactiveCatItem}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'ROOMS' ? null : 'ROOMS'))}
                  style={{
                    background: posoCatFilter === 'ROOMS' ? '#fffbeb' : 'transparent',
                    borderRadius: 8,
                  }}
                >
                  <span className={styles.catDot} style={{ background: '#f59e0b' }} />
                  <span className={styles.catName}>🏨 Rooms / Hotel</span>
                  <span className={styles.catAmt}>
                    ₹{posoActiveStats.catTotals.ROOMS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    <small style={{ color: '#64748b', marginLeft: 4 }}>
                      ({Math.round((posoActiveStats.catTotals.ROOMS / posoActiveStats.totalAmount) * 100) || 0}%)
                    </small>
                  </span>
                </div>

                <div
                  className={styles.interactiveCatItem}
                  onClick={() => setPosoCatFilter((prev) => (prev === 'OTHERS' ? null : 'OTHERS'))}
                  style={{
                    background: posoCatFilter === 'OTHERS' ? '#faf5ff' : 'transparent',
                    borderRadius: 8,
                  }}
                >
                  <span className={styles.catDot} style={{ background: '#8b5cf6' }} />
                  <span className={styles.catName}>📦 Others / Spares</span>
                  <span className={styles.catAmt}>
                    ₹{posoActiveStats.catTotals.OTHERS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    <small style={{ color: '#64748b', marginLeft: 4 }}>
                      ({Math.round((posoActiveStats.catTotals.OTHERS / posoActiveStats.totalAmount) * 100) || 0}%)
                    </small>
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Unified Table Card (Toolbar + Active View Mode) */}
          <div className={styles.modernTableContainer}>
            <div className={styles.modernTableHeaderRow}>
              <div className={styles.tableCountLabel}>
                <span>{posoViewMode === 'grouped' ? '📦' : posoViewMode === 'itemized' ? '📄' : '📊'}</span>
                <span>
                  {posoViewMode === 'grouped'
                    ? `${posoGroupedOrders.length} PO / SO Orders (${posoFilteredClaims.length} Claims)`
                    : posoViewMode === 'itemized'
                    ? `${posoFilteredClaims.length} Individual Claims across ${posoActiveStats.ordersCount} Orders`
                    : `Cost Matrix — ${posoGroupedOrders.length} PO / SO Orders`}
                </span>
              </div>

              <div className={styles.segmentedTabGroup}>
                <button
                  type="button"
                  className={`${styles.segmentedTabBtn} ${posoViewMode === 'grouped' ? styles.segmentedTabBtnActive : ''}`}
                  onClick={() => setPosoViewMode('grouped')}
                >
                  📦 Combined ({posoGroupedOrders.length})
                </button>
                <button
                  type="button"
                  className={`${styles.segmentedTabBtn} ${posoViewMode === 'itemized' ? styles.segmentedTabBtnActive : ''}`}
                  onClick={() => setPosoViewMode('itemized')}
                >
                  📄 Claims ({posoFilteredClaims.length})
                </button>
                <button
                  type="button"
                  className={`${styles.segmentedTabBtn} ${posoViewMode === 'summary' ? styles.segmentedTabBtnActive : ''}`}
                  onClick={() => setPosoViewMode('summary')}
                >
                  📊 Matrix ({posoGroupedOrders.length})
                </button>
              </div>
            </div>

          {/* VIEW MODE 1 (DEFAULT): Combined by PO / SO Master Table */}
          {posoViewMode === 'grouped' && (
              <div className={styles.tableScrollWrapper}>
                <table className={styles.sleekTable}>
                  <thead>
                    <tr>
                      <th
                        className={styles.sortableTh}
                        style={{ width: '17%' }}
                        onClick={() => togglePosoSort('poSoNo')}
                        title="Sort by PO / SO Number"
                      >
                        PO / SO Order # {posoSortBy === 'poSoNo' ? (posoSortDir === 'asc' ? '↑' : '↓') : ''}
                      </th>
                      <th style={{ width: '19%' }}>Customer & Site</th>
                      <th style={{ width: '17%' }}>Team / Person</th>
                      <th
                        className={styles.sortableTh}
                        style={{ width: '13%' }}
                        onClick={() => togglePosoSort('latestDate')}
                        title="Sort by latest activity date"
                      >
                        Dates & Claims {posoSortBy === 'latestDate' ? (posoSortDir === 'asc' ? '↑' : '↓') : ''}
                      </th>
                      <th style={{ width: '18%' }}>Category Mix</th>
                      <th
                        className={styles.sortableTh}
                        style={{ width: '10%', textAlign: 'right' }}
                        onClick={() => togglePosoSort('totalAmount')}
                        title="Sort by total spend"
                      >
                        Total Spend {posoSortBy === 'totalAmount' ? (posoSortDir === 'asc' ? '↑' : '↓') : ''}
                      </th>
                      <th style={{ width: '6%', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posoLoading ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '40px' }}>
                          <div>Loading project costing intelligence...</div>
                        </td>
                      </tr>
                    ) : posoGroupedOrders.length === 0 ? (
                      <tr>
                        <td colSpan={7}>
                          <div className={styles.emptyState}>
                            <div className={styles.emptyIcon}>🏷️</div>
                            <div className={styles.emptyText}>No PO / SO Project Expenses Found</div>
                            <div className={styles.emptySub}>
                              Expenses submitted or imported with a PO / SO Number will automatically combine here.
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      posoGroupedOrders.map((grp) => {
                        const isUnassigned = !grp.poSoNo || grp.poSoNo === 'Unassigned';
                        const dateSpan = grp.earliestDate
                          ? `${new Date(grp.earliestDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}${
                              grp.earliestDate !== grp.latestDate
                                ? ` – ${new Date(grp.latestDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}`
                                : ''
                            }`
                          : '—';
                        const tot = grp.totalAmount || 1;
                        const custText = grp.customers.join(', ') || '—';
                        const locText = grp.locations.join(', ') || 'Site Location';

                        return (
                          <tr
                            key={grp.poSoNo}
                            onClick={() => router.push(`/expenses/reports/poso/${encodeURIComponent(grp.poSoNo)}`)}
                            className={styles.clickableTableRow}
                            title="Click to open full project intelligence page for this PO / SO"
                          >
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                <span className={isUnassigned ? styles.unassignedPoBadge : styles.goldPoBadge}>
                                  🏷️ {grp.poSoNo}
                                </span>
                                {!isUnassigned && (
                                  <button
                                    type="button"
                                    className={styles.poCopyBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                        navigator.clipboard.writeText(grp.poSoNo);
                                        setCopyToast(`Copied ${grp.poSoNo}`);
                                        setTimeout(() => setCopyToast(null), 2500);
                                      }
                                    }}
                                    title="Copy PO / SO Number"
                                  >
                                    📋
                                  </button>
                                )}
                              </div>
                              <div style={{ marginTop: 4, display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                                {grp.hasExcelImport && (
                                  <span className={styles.excelSourceBadge}>Excel</span>
                                )}
                                {grp.zones?.map((z) => (
                                  <span key={z} className={styles.softZonePill} style={{ fontSize: 10 }}>
                                    {z}
                                  </span>
                                ))}
                              </div>
                            </td>

                            <td>
                              <div className={styles.truncateLine} style={{ fontWeight: 700, color: '#0f172a', fontSize: 12.5 }} title={custText}>
                                {custText}
                              </div>
                              <div className={styles.truncateLine} style={{ fontSize: 11, color: '#64748b', marginTop: 2 }} title={locText}>
                                📍 {locText}
                              </div>
                            </td>

                            <td>
                              <div className={styles.tableUserCell}>
                                <div className={styles.userInitialsAvatar} style={{ width: 28, height: 28, fontSize: 11 }}>
                                  {grp.servicePersons[0]?.name?.charAt(0).toUpperCase() || 'E'}
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <div className={styles.truncateLine} style={{ fontWeight: 700, color: '#0f172a', fontSize: 12.5, maxWidth: 160 }} title={grp.servicePersons.map((s) => s.name).join(', ')}>
                                    {grp.servicePersons.map((s) => s.name).join(', ') || 'Engineer'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td>
                              <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b' }}>
                                {dateSpan}
                              </div>
                              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                                <span className={styles.poClaimsCountPill} style={{ fontSize: 10, padding: '1px 6px' }}>
                                  {grp.claimsCount} {grp.claimsCount === 1 ? 'claim' : 'claims'}
                                </span>{' '}
                                · {grp.itemsCount} items
                              </div>
                            </td>

                            <td>
                              <div className={styles.miniStackedBar}>
                                {grp.categories.TRAVELLING > 0 && (
                                  <div style={{ width: `${(grp.categories.TRAVELLING / tot) * 100}%`, background: '#6366f1' }} />
                                )}
                                {grp.categories.DA > 0 && (
                                  <div style={{ width: `${(grp.categories.DA / tot) * 100}%`, background: '#10b981' }} />
                                )}
                                {grp.categories.ROOMS > 0 && (
                                  <div style={{ width: `${(grp.categories.ROOMS / tot) * 100}%`, background: '#f59e0b' }} />
                                )}
                                {grp.categories.OTHERS > 0 && (
                                  <div style={{ width: `${(grp.categories.OTHERS / tot) * 100}%`, background: '#8b5cf6' }} />
                                )}
                              </div>
                              <div className={styles.poTableCatBreakdown}>
                                {grp.categories.TRAVELLING > 0 && (
                                  <div className={styles.poTableCatItem}>
                                    <span>🚗</span>
                                    <span>₹{grp.categories.TRAVELLING.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                                {grp.categories.DA > 0 && (
                                  <div className={styles.poTableCatItem}>
                                    <span>🍽️</span>
                                    <span>₹{grp.categories.DA.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                                {grp.categories.ROOMS > 0 && (
                                  <div className={styles.poTableCatItem}>
                                    <span>🏨</span>
                                    <span>₹{grp.categories.ROOMS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                                {grp.categories.OTHERS > 0 && (
                                  <div className={styles.poTableCatItem}>
                                    <span>📦</span>
                                    <span>₹{grp.categories.OTHERS.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                              </div>
                            </td>

                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontSize: 14, fontWeight: 800, color: '#1e1b4b', letterSpacing: '-0.01em' }}>
                                ₹{grp.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </div>
                            </td>

                            <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className={styles.viewDetailsBtn}
                                onClick={() => router.push(`/expenses/reports/poso/${encodeURIComponent(grp.poSoNo)}`)}
                                title={`Inspect ${grp.poSoNo}`}
                              >
                                Inspect →
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {posoGroupedOrders.length > 0 && (
                    <tfoot>
                      <tr style={{ background: '#f8fafc', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}>
                        <td colSpan={5} style={{ padding: '11px 14px', color: '#1e293b', fontSize: 12.5 }}>
                          Total Across {posoGroupedOrders.length} PO / SO Orders ({posoFilteredClaims.length} Claims):
                        </td>
                        <td style={{ padding: '11px 14px', textAlign: 'right', color: '#16a34a', fontSize: 14.5 }}>
                          ₹{posoActiveStats.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
          )}

          {/* VIEW MODE 2: Itemized Detailed Claims Table */}
          {posoViewMode === 'itemized' && (
              <div className={styles.tableScrollWrapper}>
                <table className={styles.sleekTable}>
                  <thead>
                    <tr>
                      <th style={{ width: '12%' }}>Date & Claim</th>
                      <th style={{ width: '15%' }}>PO / SO Order #</th>
                      <th style={{ width: '18%' }}>Customer & Location</th>
                      <th style={{ width: '18%' }}>Engineer & Zone</th>
                      <th style={{ width: '15%' }}>Purpose & Equipment</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Amount</th>
                      <th style={{ width: '10%', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posoLoading ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '48px' }}>
                          <div>Loading project costing intelligence...</div>
                        </td>
                      </tr>
                    ) : posoFilteredClaims.length === 0 ? (
                      <tr>
                        <td colSpan={7}>
                          <div className={styles.emptyState}>
                            <div className={styles.emptyIcon}>🏷️</div>
                            <div className={styles.emptyText}>No PO / SO Project Expenses Found</div>
                            <div className={styles.emptySub}>
                              Only real site visit expenses submitted with a PO / SO Number are reported here. When engineers submit claims with a PO / SO Number, they will automatically appear here.
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      posoFilteredClaims.map((c) => {
                        const claimReceipts = extractAllReceipts(c);
                        const hasProofs = claimReceipts.length > 0;
                        const dateObj = new Date(c.claimDate);
                        const dateStr = dateObj.toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        });
                        const zone = c.zone || c.submitter?.zone;
                        const leadName = c.submitter?.lead?.name;

                        return (
                          <tr
                            key={c.id}
                            onClick={() => setDrawerClaim(c)}
                            title="Click to slide open full details & receipts"
                          >
                            <td>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{dateStr}</div>
                              <div style={{ fontFamily: 'monospace', fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                <span>#{c.claimNumber}</span>
                                {c.source === 'EXCEL_IMPORT' && (
                                  <span style={{ background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe', borderRadius: 4, padding: '0 4px', fontSize: 9.5, fontFamily: 'sans-serif', fontWeight: 700 }}>
                                    Excel
                                  </span>
                                )}
                              </div>
                            </td>

                            <td>
                              {c.poSoNo ? (
                                <span className={styles.goldPoBadge}>
                                  🏷️ {c.poSoNo}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>
                                  Unassigned
                                </span>
                              )}
                            </td>

                            <td>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>
                                {c.customer || '—'}
                              </div>
                              <div style={{ fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                <span>📍</span>
                                <span>{c.location || 'Site'}</span>
                              </div>
                            </td>

                            <td>
                              <div className={styles.tableUserCell}>
                                <div className={styles.userInitialsAvatar}>
                                  {c.submitter?.name?.charAt(0).toUpperCase() || 'E'}
                                </div>
                                <div>
                                  <div className={styles.userNameLine}>{c.submitter?.name || 'Engineer'}</div>
                                  {zone && (
                                    <div className={styles.userSubLine}>
                                      <span className={styles.softZonePill}>{zone}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td>
                              <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b' }}>
                                {c.purpose || 'Site Visit'}
                              </div>
                              <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                                {c.ticketNo && <span>Tkt: {c.ticketNo} </span>}
                                {c.machineNo && <span>• Mach: {c.machineNo}</span>}
                              </div>
                            </td>

                            <td style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 800, color: '#4338ca', fontSize: 13.5 }}>
                                ₹{c.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </div>
                              <span
                                className={styles.statusPill}
                                style={{
                                  fontSize: 9.5,
                                  padding: '1px 6px',
                                  marginTop: 3,
                                  background: STATUS_COLORS[c.status]?.bg,
                                  color: STATUS_COLORS[c.status]?.color,
                                  border: `1px solid ${STATUS_COLORS[c.status]?.border}`,
                                }}
                              >
                                {c.status}
                              </span>
                            </td>

                            <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className={styles.rowViewBtn}
                                onClick={() => setDrawerClaim(c)}
                                title="Slide open full details & receipt proof"
                              >
                                {hasProofs ? `📎 ${claimReceipts.length}` : 'View'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
          )}

          {/* VIEW MODE 3: Grouped PO / SO Cost Matrix Table */}
          {posoViewMode === 'summary' && (
              <div className={styles.tableScrollWrapper}>
                <table className={styles.sleekTable}>
                  <thead>
                    <tr>
                      <th style={{ width: '18%' }}>PO / SO Order #</th>
                      <th style={{ width: '22%' }}>Customer(s)</th>
                      <th style={{ width: '10%', textAlign: 'center' }}>Claims</th>
                      <th style={{ width: '12%' }}>Engineers</th>
                      <th style={{ width: '9%', textAlign: 'right' }}>🚗 Travel</th>
                      <th style={{ width: '9%', textAlign: 'right' }}>🍽️ DA</th>
                      <th style={{ width: '9%', textAlign: 'right' }}>🏨 Room</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>Total Spent</th>
                      <th style={{ width: '10%', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!posoGroupedOrders || posoGroupedOrders.length === 0 ? (
                      <tr>
                        <td colSpan={9}>
                          <div className={styles.emptyState}>
                            <div className={styles.emptyIcon}>📊</div>
                            <div className={styles.emptyText}>No PO / SO Order Summaries Available</div>
                            <div className={styles.emptySub}>
                              Claims with PO / SO numbers will be automatically aggregated here.
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      posoGroupedOrders.map((grp) => (
                        <tr key={grp.poSoNo}>
                          <td>
                            <span className={styles.goldPoBadge} style={{ fontSize: 13, padding: '4px 10px' }}>
                              🏷️ {grp.poSoNo}
                            </span>
                            {grp.zones?.length > 0 && (
                              <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                                {grp.zones.map((z) => (
                                  <span key={z} className={styles.softZonePill}>
                                    {z}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>

                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
                              {grp.customers.join(', ') || '—'}
                            </div>
                            {grp.earliestDate && (
                              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                                {new Date(grp.earliestDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                                {' — '}
                                {new Date(grp.latestDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </div>
                            )}
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            <span style={{ fontWeight: 800, fontSize: 13, color: '#334155' }}>
                              {grp.claimsCount}
                            </span>
                            <div style={{ fontSize: 10, color: '#64748b' }}>
                              {grp.itemsCount} items
                            </div>
                          </td>

                          <td>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#1e293b' }}>
                              {grp.servicePersons?.map((s) => s.name).join(', ') || '—'}
                            </div>
                          </td>

                          <td style={{ textAlign: 'right', fontSize: 12, color: '#475569' }}>
                            ₹{grp.categories?.TRAVELLING?.toLocaleString('en-IN', { maximumFractionDigits: 0 }) || 0}
                          </td>

                          <td style={{ textAlign: 'right', fontSize: 12, color: '#475569' }}>
                            ₹{grp.categories?.DA?.toLocaleString('en-IN', { maximumFractionDigits: 0 }) || 0}
                          </td>

                          <td style={{ textAlign: 'right', fontSize: 12, color: '#475569' }}>
                            ₹{grp.categories?.ROOMS?.toLocaleString('en-IN', { maximumFractionDigits: 0 }) || 0}
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 14, fontWeight: 800, color: '#2c2560' }}>
                              ₹{grp.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </div>
                          </td>

                          <td style={{ textAlign: 'center' }}>
                            <button
                              type="button"
                              className={styles.viewDetailsBtn}
                              onClick={() => router.push(`/expenses/reports/poso/${encodeURIComponent(grp.poSoNo)}`)}
                              title={`Inspect ${grp.poSoNo}`}
                            >
                              Inspect →
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
          )}
          </div>
        </div>
      )}

      {/* ==================== 3. SLIDE-OVER INSPECTION DRAWER (WORLD-CLASS) ==================== */}
      {drawerClaim && (
        <div className={styles.drawerBackdrop} onClick={() => setDrawerClaim(null)}>
          <div className={styles.drawerPanel} onClick={(e) => e.stopPropagation()}>
            {/* Drawer Header */}
            <div className={styles.drawerHeader}>
              <div className={styles.drawerHeaderTitle}>
                <span style={{ fontSize: 18 }}>📋</span>
                <span style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                  Claim #{drawerClaim.claimNumber}
                </span>
                <span
                  className={styles.statusPill}
                  style={{
                    background: STATUS_COLORS[drawerClaim.status]?.bg,
                    color: STATUS_COLORS[drawerClaim.status]?.color,
                    border: `1px solid ${STATUS_COLORS[drawerClaim.status]?.border}`,
                  }}
                >
                  {drawerClaim.status}
                </span>
              </div>
              <button
                type="button"
                className={styles.drawerCloseBtn}
                onClick={() => setDrawerClaim(null)}
                title="Close drawer"
              >
                ✕
              </button>
            </div>

            {/* Drawer Scrollable Content */}
            <div className={styles.drawerBody}>
              {/* Hero Snapshot */}
              <div className={styles.drawerHeroCard}>
                <div>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#c7d2fe', fontWeight: 700 }}>
                    Total Claim Amount
                  </div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: '#ffffff', marginTop: 2 }}>
                    ₹{drawerClaim.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12, color: '#c7d2fe', fontWeight: 600 }}>
                    {new Date(drawerClaim.claimDate).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                    {drawerClaim.items?.length || 0} line item{drawerClaim.items?.length > 1 ? 's' : ''}
                  </div>
                </div>
              </div>

              {/* Project & Order Details Box */}
              <div className={styles.drawerSectionBox}>
                <div className={styles.drawerSectionTitle}>
                  <span>🏷️</span> Work Order & Project Details
                </div>
                <div className={styles.drawerMetaGrid}>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>PO / SO Order #</span>
                    <span className={styles.drawerMetaValue} style={{ color: '#92400e' }}>
                      {drawerClaim.poSoNo ? `🏷️ ${drawerClaim.poSoNo}` : 'Unassigned'}
                    </span>
                  </div>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Customer & Location</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.customer || '—'} · {drawerClaim.location || 'Site'}
                    </span>
                  </div>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Ticket #</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.ticketNo || 'None'}
                    </span>
                  </div>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Machine #</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.machineNo || 'None'}
                    </span>
                  </div>
                </div>

                {drawerClaim.purpose && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #f1f5f9' }}>
                    <span className={styles.drawerMetaLabel}>Purpose of Visit</span>
                    <div style={{ fontSize: 13, color: '#1e293b', fontWeight: 600, marginTop: 3 }}>
                      {drawerClaim.purpose}
                    </div>
                  </div>
                )}
              </div>

              {/* Service Person & Lead Details Box */}
              <div className={styles.drawerSectionBox}>
                <div className={styles.drawerSectionTitle}>
                  <span>👤</span> Field Service Personnel
                </div>
                <div className={styles.drawerMetaGrid}>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Engineer Name</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.submitter?.name || 'Engineer'}
                    </span>
                  </div>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Operational Zone</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.zone || drawerClaim.submitter?.zone ? (
                        <span className={styles.softZonePill}>
                          {drawerClaim.zone || drawerClaim.submitter?.zone}
                        </span>
                      ) : (
                        '—'
                      )}
                    </span>
                  </div>
                  <div className={styles.drawerMetaItem}>
                    <span className={styles.drawerMetaLabel}>Team Lead</span>
                    <span className={styles.drawerMetaValue}>
                      {drawerClaim.submitter?.lead?.name || 'Direct / Head'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Itemized Line Items Table */}
              <div className={styles.drawerSectionBox}>
                <div className={styles.drawerSectionTitle}>
                  <span>🧾</span> Itemized Expense Lines
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b', fontSize: 11, textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px' }}>Category</th>
                      <th style={{ padding: '6px 8px' }}>Description</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right' }}>Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(drawerClaim.items || []).map((it, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 8px', fontWeight: 700 }}>
                          {it.category === 'DA' && '🍽️ DA'}
                          {it.category === 'TRAVELLING' && '🚗 Travel'}
                          {it.category === 'ROOMS' && '🏨 Hotel'}
                          {it.category === 'OTHERS' && '📦 Spares'}
                          {!['DA', 'TRAVELLING', 'ROOMS', 'OTHERS'].includes(it.category) && it.category}
                        </td>
                        <td style={{ padding: '8px 8px', color: '#334155' }}>
                          {it.description || '—'}
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'right', fontWeight: 700, color: '#4338ca' }}>
                          ₹{it.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Receipts Proof Preview */}
              {(() => {
                const proofs = extractAllProofs(drawerClaim);
                if (proofs.length === 0) return null;
                return (
                  <div className={styles.drawerSectionBox}>
                    <div className={styles.drawerSectionTitle}>
                      <span>📎</span> Receipts & Proof Attachments ({proofs.length})
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {proofs.map((p, pIdx) => (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => {
                            setProofViewer({
                              open: true,
                              proofs,
                              index: pIdx,
                              title: `Claim #${drawerClaim.claimNumber} • Receipt ${pIdx + 1} of ${proofs.length}`,
                              subtitle: `Submitted by ${drawerClaim.submitter?.name || 'Engineer'}`,
                            });
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 4,
                            padding: 6,
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            borderRadius: 8,
                            cursor: 'pointer',
                          }}
                        >
                          <img
                            src={p.url}
                            alt={`Receipt ${pIdx + 1}`}
                            style={{ width: 80, height: 60, objectFit: 'cover', borderRadius: 4 }}
                          />
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: '#1d4ed8' }}>
                            🔍 View Full
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Drawer Footer */}
            <div className={styles.drawerFooter}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setDrawerClaim(null)}
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== IMPROVED WORLD-CLASS CLAIM INSPECTION MODAL ==================== */}
      {inspectClaim && (() => {
        const claimReceipts = extractAllReceipts(inspectClaim);
        const allProofs = extractAllProofs(inspectClaim);
        const hasProofs = claimReceipts.length > 0;
        const submitter = inspectClaim.submitter || {};
        const approval = inspectClaim.approvals?.[0];

        return (
          <div className={styles.modalOverlay} onClick={() => setInspectClaim(null)}>
            <div
              className={`${styles.modalContent} ${hasProofs ? styles.modalContentSplitPane : ''}`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Toast Notification when copied */}
              {copyToast && (
                <div className={styles.modalFloatingToast}>
                  <span>✓</span> {copyToast}
                </div>
              )}

              {/* Modal Header */}
              <div className={styles.modalHeader}>
                <div className={styles.modalHeaderLeft}>
                  <div className={styles.modalTitle}>
                    <span>📋</span>
                    <span>Expense Claim Voucher #{inspectClaim.claimNumber}</span>
                  </div>
                  <span
                    className={styles.statusPill}
                    style={{
                      background: STATUS_COLORS[inspectClaim.status]?.bg,
                      color: STATUS_COLORS[inspectClaim.status]?.color,
                      border: `1px solid ${STATUS_COLORS[inspectClaim.status]?.border}`,
                      fontSize: '11.5px',
                      padding: '3px 10px',
                    }}
                  >
                    {inspectClaim.status}
                  </span>
                  {hasProofs && (
                    <span className={styles.proofCountBadge}>
                      📎 {claimReceipts.length} Attached Proof{claimReceipts.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className={styles.modalHeaderActionBtn}
                    onClick={() => {
                      navigator.clipboard.writeText(inspectClaim.claimNumber);
                      setCopyToast('Claim # Copied to clipboard!');
                      setTimeout(() => setCopyToast(null), 2000);
                    }}
                    title="Copy Claim ID"
                  >
                    Copy ID
                  </button>
                  <button
                    className={styles.modalClose}
                    onClick={() => setInspectClaim(null)}
                    title="Close modal (Esc)"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Split Pane Body */}
              <div className={styles.splitPaneContainer}>
                {/* LEFT PANE: Scrollable All-Field Inspection */}
                <div className={styles.splitPaneLeft}>
                  <div className={styles.modalBody}>
                    {/* 4 Metric Hero Cards */}
                    <div className={styles.modalHeroGrid}>
                      <div className={`${styles.modalMetricCard} ${styles.modalMetricCardHighlight}`}>
                        <div className={styles.modalMetricLabel}>Total Claimed Amount</div>
                        <div className={`${styles.modalMetricValue} ${styles.modalMetricValueHighlight}`}>
                          ₹{inspectClaim.totalAmount?.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </div>
                        <div className={styles.modalMetricSub}>
                          {inspectClaim.items?.length || 0} line item{inspectClaim.items?.length === 1 ? '' : 's'}
                        </div>
                      </div>

                      <div className={styles.modalMetricCard}>
                        <div className={styles.modalMetricLabel}>Service Person</div>
                        <div className={styles.modalMetricValue} style={{ fontSize: '14px' }}>
                          {submitter.name || '—'}
                        </div>
                        <div className={styles.modalMetricSub}>
                          {submitter.zone || 'Service Engineer'}
                        </div>
                      </div>

                      <div className={styles.modalMetricCard}>
                        <div className={styles.modalMetricLabel}>Site Visit Date</div>
                        <div className={styles.modalMetricValue} style={{ fontSize: '13px' }}>
                          {new Date(inspectClaim.claimDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className={styles.modalMetricSub} title={`${inspectClaim.customer || ''} (${inspectClaim.location || ''})`}>
                          {inspectClaim.customer || '—'} · {inspectClaim.location || '—'}
                        </div>
                      </div>

                      <div className={styles.modalMetricCard} style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                        <div className={styles.modalMetricLabel} style={{ color: '#92400e' }}>PO / SO Order Reference</div>
                        <div className={styles.modalMetricValue} style={{ fontSize: '14px', color: '#92400e', fontWeight: 800 }}>
                          {inspectClaim.poSoNo || 'None'}
                        </div>
                        <div className={styles.modalMetricSub} style={{ color: '#b45309' }}>
                          Ticket: {inspectClaim.ticketNo || '—'}
                        </div>
                      </div>
                    </div>

                    {/* All Fields 2-Column Structured Card Grid */}
                    <div className={styles.modalDetailsGrid}>
                      {/* Box 1: Submitter & Site Information */}
                      <div className={styles.modalInfoBox}>
                        <div className={styles.modalInfoBoxHeader}>
                          <span>👤</span>
                          <span>Service Person & Site Visit Information</span>
                        </div>
                        <div className={styles.modalInfoList}>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Technician / Submitter:</span>
                            <span className={styles.modalInfoVal}>
                              <strong>{submitter.name || '—'}</strong>
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Zone / Territory:</span>
                            <span className={styles.modalInfoVal}>
                              {submitter.zone || inspectClaim.zone || 'Unassigned'}
                            </span>
                          </div>
                          {submitter.email && (
                            <div className={styles.modalInfoRow}>
                              <span className={styles.modalInfoLabel}>Email:</span>
                              <span className={styles.modalInfoVal}>
                                <a href={`mailto:${submitter.email}`} className={styles.infoLink}>
                                  {submitter.email}
                                </a>
                              </span>
                            </div>
                          )}
                          {submitter.phone && (
                            <div className={styles.modalInfoRow}>
                              <span className={styles.modalInfoLabel}>Phone:</span>
                              <span className={styles.modalInfoVal}>
                                <a href={`tel:${submitter.phone}`} className={styles.infoLink}>
                                  {submitter.phone}
                                </a>
                              </span>
                            </div>
                          )}
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Customer Name:</span>
                            <span className={styles.modalInfoVal}>
                              <strong style={{ color: '#2c2560' }}>{inspectClaim.customer || '—'}</strong>
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Site Location / City:</span>
                            <span className={styles.modalInfoVal}>
                              📍 {inspectClaim.location || '—'}
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Visit Date:</span>
                            <span className={styles.modalInfoVal}>
                              {new Date(inspectClaim.claimDate).toLocaleDateString('en-IN', {
                                weekday: 'short',
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Submission Time:</span>
                            <span className={styles.modalInfoVal}>
                              {inspectClaim.createdAt
                                ? new Date(inspectClaim.createdAt).toLocaleString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : '—'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Box 2: Work Order, PO/SO & Audit History */}
                      <div className={styles.modalInfoBox}>
                        <div className={styles.modalInfoBoxHeader}>
                          <span>🏷️</span>
                          <span>Order, Machine & Audit Trail</span>
                        </div>
                        <div className={styles.modalInfoList}>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>PO / SO Number:</span>
                            <span className={styles.modalInfoVal}>
                              {inspectClaim.poSoNo ? (
                                <div className={styles.poDetailPillGroup}>
                                  <span className={styles.poModalBadge}>🏷️ {inspectClaim.poSoNo}</span>
                                  <button
                                    type="button"
                                    className={styles.miniCopyBtn}
                                    onClick={() => {
                                      navigator.clipboard.writeText(inspectClaim.poSoNo);
                                      setCopyToast('PO/SO Copied!');
                                      setTimeout(() => setCopyToast(null), 2000);
                                    }}
                                    title="Copy PO / SO number"
                                  >
                                    Copy
                                  </button>
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>None</span>
                              )}
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Ticket Number:</span>
                            <span className={styles.modalInfoVal}>
                              {inspectClaim.ticketNo ? (
                                <div className={styles.poDetailPillGroup}>
                                  <span className={styles.ticketModalBadge}>🎫 {inspectClaim.ticketNo}</span>
                                  <button
                                    type="button"
                                    className={styles.miniCopyBtn}
                                    onClick={() => {
                                      navigator.clipboard.writeText(inspectClaim.ticketNo);
                                      setCopyToast('Ticket # Copied!');
                                      setTimeout(() => setCopyToast(null), 2000);
                                    }}
                                    title="Copy Ticket number"
                                  >
                                    Copy
                                  </button>
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>None</span>
                              )}
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Machine Number:</span>
                            <span className={styles.modalInfoVal}>
                              {inspectClaim.machineNo ? (
                                <span className={styles.machineModalBadge}>⚙️ {inspectClaim.machineNo}</span>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>None</span>
                              )}
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Claim Status:</span>
                            <span className={styles.modalInfoVal}>
                              <span
                                className={styles.statusPill}
                                style={{
                                  background: STATUS_COLORS[inspectClaim.status]?.bg,
                                  color: STATUS_COLORS[inspectClaim.status]?.color,
                                  border: `1px solid ${STATUS_COLORS[inspectClaim.status]?.border}`,
                                  padding: '2px 8px',
                                  fontSize: '11px',
                                }}
                              >
                                {inspectClaim.status}
                              </span>
                            </span>
                          </div>
                          <div className={styles.modalInfoRow}>
                            <span className={styles.modalInfoLabel}>Approved / Reviewed By:</span>
                            <span className={styles.modalInfoVal}>
                              {approval?.approver?.name || (inspectClaim.status === 'APPROVED' ? 'Admin / Team Lead' : 'Awaiting Review')}
                            </span>
                          </div>
                          {approval?.actionDate && (
                            <div className={styles.modalInfoRow}>
                              <span className={styles.modalInfoLabel}>Approval Date:</span>
                              <span className={styles.modalInfoVal}>
                                {new Date(approval.actionDate).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          )}
                          {approval?.comment && (
                            <div className={styles.modalInfoRow}>
                              <span className={styles.modalInfoLabel}>Review Comments:</span>
                              <span className={styles.modalInfoVal} style={{ fontStyle: 'italic', color: '#475569' }}>
                                "{approval.comment}"
                              </span>
                            </div>
                          )}
                          {inspectClaim.rejectionReason && (
                            <div className={styles.modalInfoRow}>
                              <span className={styles.modalInfoLabel} style={{ color: '#e11d48' }}>Rejection Reason:</span>
                              <span className={styles.modalInfoVal} style={{ color: '#e11d48', fontWeight: 600 }}>
                                {inspectClaim.rejectionReason}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Purpose of Site Visit */}
                    <div className={styles.modalSection}>
                      <div className={styles.modalSectionHeader}>
                        <span className={styles.modalSectionTitle}>
                          <span>🎯</span> Purpose of Site Visit / Scope
                        </span>
                      </div>
                      <div className={styles.purposeCallout}>
                        {inspectClaim.purpose || 'General Service Visit'}
                      </div>
                    </div>

                    {/* Items Breakdown Table */}
                    <div className={styles.modalSection}>
                      <div className={styles.modalSectionHeader}>
                        <span className={styles.modalSectionTitle}>
                          <span>🧾</span> Itemized Expense Breakdown
                        </span>
                        <span className={styles.modalSectionBadge}>
                          {inspectClaim.items?.length || 0} line item{inspectClaim.items?.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                        <table className={styles.itemizedTable}>
                          <thead>
                            <tr>
                              <th style={{ width: '5%', textAlign: 'center' }}>#</th>
                              <th style={{ width: '20%' }}>Category</th>
                              <th style={{ width: '42%' }}>Particulars & Description</th>
                              <th style={{ width: '15%' }}>Date</th>
                              <th style={{ width: '18%', textAlign: 'right' }}>Amount (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inspectClaim.items?.map((item, idx) => {
                              const itemReceipts = item.receiptUrl ? item.receiptUrl.split(',').map((u) => u.trim()).filter(Boolean) : [];

                              return (
                                <tr key={idx}>
                                  <td style={{ textAlign: 'center', color: '#94a3b8', fontSize: '11px', fontWeight: 600 }}>
                                    {idx + 1}
                                  </td>
                                  <td>
                                    <span className={styles.catSplitTag}>
                                      {item.category === 'DA' && '🍽️ Daily Allowance'}
                                      {item.category === 'TRAVELLING' && '🚗 Travelling'}
                                      {item.category === 'ROOMS' && '🏨 Accommodations'}
                                      {item.category === 'OTHERS' && '📦 Others & Misc'}
                                      {!['DA', 'TRAVELLING', 'ROOMS', 'OTHERS'].includes(item.category) && item.category}
                                    </span>
                                  </td>
                                  <td>
                                    <div style={{ fontSize: '13px', color: '#1e293b', fontWeight: 500 }}>
                                      {item.description || 'Site Service Expense'}
                                    </div>
                                    {itemReceipts.length > 0 && (
                                      <div style={{ marginTop: '4px' }}>
                                        <button
                                          type="button"
                                          className={styles.proofPillBtn}
                                          style={{ padding: '2px 8px', fontSize: '11px' }}
                                          onClick={() => {
                                            const firstUrl = resolveReceiptUrl(itemReceipts[0]);
                                            const matchIdx = allProofs.findIndex((p) => p.url === firstUrl);
                                            setProofViewer({
                                              open: true,
                                              proofs: allProofs,
                                              index: matchIdx >= 0 ? matchIdx : 0,
                                              title: `Claim #${inspectClaim.claimNumber} • ${item.category} Receipt`,
                                              subtitle: `Submitted by ${submitter.name || 'Service Person'}`,
                                            });
                                          }}
                                        >
                                          📎 Item Receipt ({itemReceipts.length})
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ color: '#64748b', fontSize: '12px', whiteSpace: 'nowrap' }}>
                                    {item.expenseDate
                                      ? new Date(item.expenseDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                                      : '—'}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#4338ca', fontSize: '13.5px' }}>
                                    ₹{item.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                  </td>
                                </tr>
                              );
                            })}

                            {/* Summary Total Row */}
                            <tr className={styles.itemTotalRow}>
                              <td colSpan={4} style={{ fontWeight: 800, textAlign: 'right', paddingRight: '12px' }}>
                                Total Claim Amount:
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: '#4338ca', fontSize: '15px' }}>
                                ₹{inspectClaim.totalAmount?.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Modal Footer */}
                  <div className={styles.modalFooter}>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      onClick={() => setInspectClaim(null)}
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* RIGHT PANE: Pinned Proof Viewer (always visible!) */}
                {hasProofs && (
                  <InlineProofPanel
                    claimReceipts={claimReceipts}
                    allProofs={allProofs}
                    inspectClaim={inspectClaim}
                    setProofViewer={setProofViewer}
                    resolveReceiptUrl={resolveReceiptUrl}
                    isPdfReceipt={isPdfReceipt}
                    getReceiptFileName={getReceiptFileName}
                    styles={styles}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ==================== IMPROVED WORLD-CLASS ADVANCE INSPECTION MODAL ==================== */}
      {inspectAdvance && (() => {
        const requester = inspectAdvance.requester || {};
        const approval = inspectAdvance.approvals?.[0];

        return (
          <div className={styles.modalOverlay} onClick={() => setInspectAdvance(null)}>
            <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
              {/* Toast Notification when copied */}
              {copyToast && (
                <div className={styles.modalFloatingToast}>
                  <span>✓</span> {copyToast}
                </div>
              )}

              <div className={styles.modalHeader}>
                <div className={styles.modalHeaderLeft}>
                  <div className={styles.modalTitle}>
                    <span>💰</span>
                    <span>Advance Request #{inspectAdvance.advanceNumber}</span>
                  </div>
                  <span
                    className={styles.statusPill}
                    style={{
                      background: STATUS_COLORS[inspectAdvance.status]?.bg,
                      color: STATUS_COLORS[inspectAdvance.status]?.color,
                      border: `1px solid ${STATUS_COLORS[inspectAdvance.status]?.border}`,
                      fontSize: '11.5px',
                      padding: '3px 10px',
                    }}
                  >
                    {inspectAdvance.status}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className={styles.modalHeaderActionBtn}
                    onClick={() => {
                      navigator.clipboard.writeText(inspectAdvance.advanceNumber);
                      setCopyToast('Advance # Copied to clipboard!');
                      setTimeout(() => setCopyToast(null), 2000);
                    }}
                    title="Copy Advance ID"
                  >
                    Copy ID
                  </button>
                  <button
                    className={styles.modalClose}
                    onClick={() => setInspectAdvance(null)}
                    title="Close modal (Esc)"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className={styles.modalBody}>
                {/* 4 Metric Hero Cards */}
                <div className={styles.modalHeroGrid}>
                  <div className={`${styles.modalMetricCard} ${styles.modalMetricCardEmerald}`}>
                    <div className={styles.modalMetricLabel}>Advance Amount</div>
                    <div className={`${styles.modalMetricValue} ${styles.modalMetricValueEmerald}`}>
                      ₹{inspectAdvance.amount?.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </div>
                    <div className={styles.modalMetricSub}>
                      Field Operational Advance
                    </div>
                  </div>

                  <div className={styles.modalMetricCard}>
                    <div className={styles.modalMetricLabel}>Service Person</div>
                    <div className={styles.modalMetricValue} style={{ fontSize: '14px' }}>
                      {requester.name || '—'}
                    </div>
                    <div className={styles.modalMetricSub}>
                      {requester.zone || 'Requester'}
                    </div>
                  </div>

                  <div className={styles.modalMetricCard}>
                    <div className={styles.modalMetricLabel}>Requested Date</div>
                    <div className={styles.modalMetricValue} style={{ fontSize: '13px' }}>
                      {new Date(inspectAdvance.requestedDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                    <div className={styles.modalMetricSub}>
                      {new Date(inspectAdvance.requestedDate).toLocaleDateString('en-IN', { weekday: 'short' })}
                    </div>
                  </div>

                  <div className={styles.modalMetricCard}>
                    <div className={styles.modalMetricLabel}>Settlement Status</div>
                    <div className={styles.modalMetricValue} style={{ fontSize: '13px', color: inspectAdvance.settledClaim ? '#047857' : '#b45309', fontWeight: 800 }}>
                      {inspectAdvance.settledClaim ? 'Settled' : 'Active / Pending'}
                    </div>
                    <div className={styles.modalMetricSub}>
                      {inspectAdvance.settledClaim ? `Claim #${inspectAdvance.settledClaim.claimNumber}` : 'Awaiting expense reconciliation'}
                    </div>
                  </div>
                </div>

                {/* All Fields 2-Column Structured Card Grid */}
                <div className={styles.modalDetailsGrid}>
                  {/* Box 1: Requester & Site Visit Information */}
                  <div className={styles.modalInfoBox}>
                    <div className={styles.modalInfoBoxHeader}>
                      <span>👤</span>
                      <span>Service Person & Site Visit Information</span>
                    </div>
                    <div className={styles.modalInfoList}>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Requester Name:</span>
                        <span className={styles.modalInfoVal}>
                          <strong>{requester.name || '—'}</strong>
                        </span>
                      </div>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Zone / Territory:</span>
                        <span className={styles.modalInfoVal}>
                          {requester.zone || 'Unassigned'}
                        </span>
                      </div>
                      {requester.email && (
                        <div className={styles.modalInfoRow}>
                          <span className={styles.modalInfoLabel}>Email:</span>
                          <span className={styles.modalInfoVal}>
                            <a href={`mailto:${requester.email}`} className={styles.infoLink}>
                              {requester.email}
                            </a>
                          </span>
                        </div>
                      )}
                      {requester.phone && (
                        <div className={styles.modalInfoRow}>
                          <span className={styles.modalInfoLabel}>Phone:</span>
                          <span className={styles.modalInfoVal}>
                            <a href={`tel:${requester.phone}`} className={styles.infoLink}>
                              {requester.phone}
                            </a>
                          </span>
                        </div>
                      )}
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Customer Name:</span>
                        <span className={styles.modalInfoVal}>
                          <strong style={{ color: '#2c2560' }}>{inspectAdvance.customer || '—'}</strong>
                        </span>
                      </div>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Site Location:</span>
                        <span className={styles.modalInfoVal}>
                          📍 {inspectAdvance.location || '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Box 2: Order Reference & Audit History */}
                  <div className={styles.modalInfoBox}>
                    <div className={styles.modalInfoBoxHeader}>
                      <span>🏷️</span>
                      <span>Order Reference & Approval Audit</span>
                    </div>
                    <div className={styles.modalInfoList}>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>PO / SO Number:</span>
                        <span className={styles.modalInfoVal}>
                          {inspectAdvance.poSoNo ? (
                            <div className={styles.poDetailPillGroup}>
                              <span className={styles.poModalBadge}>🏷️ {inspectAdvance.poSoNo}</span>
                              <button
                                type="button"
                                className={styles.miniCopyBtn}
                                onClick={() => {
                                  navigator.clipboard.writeText(inspectAdvance.poSoNo);
                                  setCopyToast('PO/SO Copied!');
                                  setTimeout(() => setCopyToast(null), 2000);
                                }}
                                title="Copy PO / SO number"
                              >
                                Copy
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>None</span>
                          )}
                        </span>
                      </div>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Ticket Number:</span>
                        <span className={styles.modalInfoVal}>
                          {inspectAdvance.ticketNo ? (
                            <div className={styles.poDetailPillGroup}>
                              <span className={styles.ticketModalBadge}>🎫 {inspectAdvance.ticketNo}</span>
                              <button
                                type="button"
                                className={styles.miniCopyBtn}
                                onClick={() => {
                                  navigator.clipboard.writeText(inspectAdvance.ticketNo);
                                  setCopyToast('Ticket # Copied!');
                                  setTimeout(() => setCopyToast(null), 2000);
                                }}
                                title="Copy Ticket number"
                              >
                                Copy
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>None</span>
                          )}
                        </span>
                      </div>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Approval Status:</span>
                        <span className={styles.modalInfoVal}>
                          <span
                            className={styles.statusPill}
                            style={{
                              background: STATUS_COLORS[inspectAdvance.status]?.bg,
                              color: STATUS_COLORS[inspectAdvance.status]?.color,
                              border: `1px solid ${STATUS_COLORS[inspectAdvance.status]?.border}`,
                              padding: '2px 8px',
                              fontSize: '11px',
                            }}
                          >
                            {inspectAdvance.status}
                          </span>
                        </span>
                      </div>
                      <div className={styles.modalInfoRow}>
                        <span className={styles.modalInfoLabel}>Approved By:</span>
                        <span className={styles.modalInfoVal}>
                          {approval?.approver?.name || (inspectAdvance.status === 'APPROVED' ? 'Admin / Lead' : 'Awaiting Review')}
                        </span>
                      </div>
                      {approval?.actionDate && (
                        <div className={styles.modalInfoRow}>
                          <span className={styles.modalInfoLabel}>Approval Date:</span>
                          <span className={styles.modalInfoVal}>
                            {new Date(approval.actionDate).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      )}
                      {inspectAdvance.settledClaim && (
                        <div className={styles.modalInfoRow}>
                          <span className={styles.modalInfoLabel}>Reconciled Against:</span>
                          <span className={styles.modalInfoVal}>
                            <span className={styles.settleClaimPill}>
                              Claim #{inspectAdvance.settledClaim.claimNumber} (₹{inspectAdvance.settledClaim.totalAmount?.toLocaleString('en-IN')})
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Purpose of Advance */}
                <div className={styles.modalSection}>
                  <div className={styles.modalSectionHeader}>
                    <span className={styles.modalSectionTitle}>
                      <span>🎯</span> Purpose of Advance
                    </span>
                  </div>
                  <div className={styles.purposeCallout}>
                    {inspectAdvance.purpose}
                  </div>
                </div>

                {/* Notes */}
                {inspectAdvance.notes && (
                  <div className={styles.modalSection}>
                    <div className={styles.modalSectionHeader}>
                      <span className={styles.modalSectionTitle}>
                        <span>📝</span> Additional Notes
                      </span>
                    </div>
                    <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
                      {inspectAdvance.notes}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setInspectAdvance(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ==================== BEST-IN-CLASS PROOF LIGHTBOX & DOCUMENT VIEWER ==================== */}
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

// ==================== INLINE PINNED PROOF VIEWER PANEL ====================
function InlineProofPanel({
  claimReceipts = [],
  allProofs = [],
  inspectClaim,
  setProofViewer,
  resolveReceiptUrl,
  isPdfReceipt,
  getReceiptFileName,
  styles,
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const total = claimReceipts.length;

  if (total === 0) {
    return (
      <div className={styles.splitPaneRight}>
        <div className={styles.proofPanelEmpty}>
          <div className={styles.proofPanelEmptyIcon}>📎</div>
          <div className={styles.proofPanelEmptyTitle}>No Receipts Attached</div>
          <div className={styles.proofPanelEmptySub}>No bill photos or documents were attached to this claim.</div>
        </div>
      </div>
    );
  }

  const safeIdx = Math.min(Math.max(0, activeIdx), total - 1);
  const currentRaw = claimReceipts[safeIdx] || claimReceipts[0];
  const currentUrl = resolveReceiptUrl(currentRaw);
  const isPdf = isPdfReceipt(currentRaw);
  const fileName = getReceiptFileName(currentRaw, safeIdx);

  const handleOpenFullscreen = () => {
    const matchIdx = allProofs.findIndex((p) => p.url === currentUrl || p.rawUrl === currentRaw);
    setProofViewer({
      open: true,
      proofs: allProofs.length > 0 ? allProofs : claimReceipts.map((r, i) => ({
        url: resolveReceiptUrl(r),
        rawUrl: r,
        fileName: getReceiptFileName(r, i),
        isPdf: isPdfReceipt(r),
        label: `Receipt #${i + 1}`,
      })),
      index: matchIdx >= 0 ? matchIdx : safeIdx,
      title: `Claim #${inspectClaim?.claimNumber} • Receipt ${safeIdx + 1} of ${total}`,
      subtitle: `Submitted by ${inspectClaim?.submitter?.name || 'Service Person'}`,
    });
  };

  return (
    <div className={styles.splitPaneRight}>
      {/* Proof Panel Header */}
      <div className={styles.proofPanelHeader}>
        <div className={styles.proofPanelTitle}>
          <span>📎</span>
          <span>Receipt Proof</span>
          <span className={styles.proofPanelBadge}>
            {safeIdx + 1} of {total}
          </span>
        </div>
        <button
          type="button"
          className={styles.proofPanelExpandBtn}
          onClick={handleOpenFullscreen}
          title="Open in fullscreen lightbox with zoom & rotate"
        >
          <span>⛶</span>
          <span>Expand</span>
        </button>
      </div>

      {/* Main Image Stage */}
      <div className={styles.proofPanelStage}>
        {total > 1 && (
          <>
            <button
              type="button"
              className={`${styles.proofPanelNav} ${styles.proofPanelNavPrev}`}
              disabled={safeIdx === 0}
              onClick={() => setActiveIdx((prev) => Math.max(0, prev - 1))}
              title="Previous receipt"
            >
              ◀
            </button>
            <button
              type="button"
              className={`${styles.proofPanelNav} ${styles.proofPanelNavNext}`}
              disabled={safeIdx === total - 1}
              onClick={() => setActiveIdx((prev) => Math.min(total - 1, prev + 1))}
              title="Next receipt"
            >
              ▶
            </button>
          </>
        )}

        {isPdf ? (
          <div className={styles.proofPanelPdfPlaceholder}>
            <div className={styles.proofPanelPdfIcon}>📄</div>
            <div style={{ fontWeight: 600, color: '#f8fafc' }}>PDF Document</div>
            <div style={{ fontSize: 11, color: '#94a3b8', wordBreak: 'break-all', maxWidth: 260 }}>{fileName}</div>
            <button
              type="button"
              className={styles.proofPanelPdfViewBtn}
              onClick={handleOpenFullscreen}
            >
              Open PDF Viewer
            </button>
          </div>
        ) : (
          <img
            src={currentUrl}
            alt={fileName}
            className={styles.proofPanelImage}
            onClick={handleOpenFullscreen}
            title="Click to view fullscreen with zoom & rotate"
          />
        )}
      </div>

      {/* Bottom Filmstrip */}
      {total > 1 && (
        <div className={styles.proofPanelFilmstrip}>
          {claimReceipts.map((r, idx) => {
            const url = resolveReceiptUrl(r);
            const rIsPdf = isPdfReceipt(r);
            const isActive = idx === safeIdx;

            return (
              <button
                key={idx}
                type="button"
                className={`${styles.proofPanelThumb} ${isActive ? styles.proofPanelThumbActive : ''}`}
                onClick={() => setActiveIdx(idx)}
                title={`Receipt ${idx + 1}`}
              >
                {rIsPdf ? (
                  <div className={styles.proofPanelThumbPdf}>
                    <span>PDF</span>
                  </div>
                ) : (
                  <img src={url} alt={`Receipt ${idx + 1}`} className={styles.proofPanelThumbImg} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
