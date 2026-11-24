'use client';

import { useState, useRef, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import styles from './ImportExpensesModal.module.css';
import {
  IconUpload,
  IconX,
  IconCheckCircle,
  IconAlertTriangle,
  IconFileText,
} from '@/components/icons';

const CATEGORY_OPTIONS = [
  { value: 'TRAVELLING', label: 'Travelling' },
  { value: 'DA', label: 'Daily Allowance (DA)' },
  { value: 'ROOMS', label: 'Rooms / Stay' },
  { value: 'OTHERS', label: 'Others' },
];

export default function ImportExpensesModal({ isOpen, onClose, onImportSuccess }) {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');

  const [preview, setPreview] = useState(null);
  const [rows, setRows] = useState([]);
  const [importStatus, setImportStatus] = useState('APPROVED');
  const [defaultCustomer, setDefaultCustomer] = useState('');
  const [defaultPurpose, setDefaultPurpose] = useState('');
  const [commitResult, setCommitResult] = useState(null);
  const [targetUsers, setTargetUsers] = useState([]);
  const [selectedTargetUserId, setSelectedTargetUserId] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    api.get('/expenses/import/targets')
      .then((res) => {
        const list = res.data?.users || [];
        setTargetUsers(list);
        if (list.length === 1) {
          setSelectedTargetUserId(String(list[0].id));
        }
      })
      .catch((err) => {
        console.error('Failed to load import target users:', err);
      });
  }, [isOpen]);

  const resetAll = () => {
    setError('');
    setPreview(null);
    setRows([]);
    setDefaultCustomer('');
    setDefaultPurpose('');
    setImportStatus('APPROVED');
    setCommitResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    setSelectedTargetUserId('');
    resetAll();
    onClose();
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (!selectedTargetUserId) {
      setError('Please select a Team Lead first before uploading the Excel file.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setError('');
    setUploading(true);
    setCommitResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('targetUserId', selectedTargetUserId);

      const res = await api.post('/expenses/import/preview', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setPreview(res.data);
      setRows(res.data.rows || []);
    } catch (err) {
      console.error('Import preview error:', err);
      setError(err?.response?.data?.error || 'Failed to read Excel file.');
    } finally {
      setUploading(false);
    }
  };

  const handleTargetUserChange = (newTargetId) => {
    setSelectedTargetUserId(newTargetId);
    if (!newTargetId || rows.length === 0) return;
    const found = targetUsers.find((u) => String(u.id) === String(newTargetId));
    if (!found) return;
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        matchedUser: {
          id: found.id,
          name: found.name,
          employeeCode: found.employeeCode,
          role: found.role,
          matchedBy: 'MANUAL_SELECTION',
        },
      }))
    );
  };

  const updateRow = (idx, field, value) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))
    );
  };

  const applyBulkCustomer = () => {
    if (!defaultCustomer.trim()) return;
    const val = defaultCustomer.trim();
    setRows((prev) =>
      prev.map((r) => (r.isDuplicate ? r : { ...r, customer: val }))
    );
  };

  const applyBulkPurpose = () => {
    if (!defaultPurpose.trim()) return;
    const val = defaultPurpose.trim();
    setRows((prev) =>
      prev.map((r) => (r.isDuplicate ? r : { ...r, purpose: val }))
    );
  };

  const toggleAllSelected = (checked) => {
    setRows((prev) =>
      prev.map((r) =>
        r.isDuplicate || !(Number(r.amount) > 0)
          ? { ...r, selected: false }
          : { ...r, selected: checked }
      )
    );
  };

  const stats = useMemo(() => {
    const selected = rows.filter((r) => r.selected && !r.isDuplicate && Number(r.amount) > 0);
    const duplicates = rows.filter((r) => r.isDuplicate).length;
    const missingPo = selected.filter((r) => !String(r.poSoNo || '').trim()).length;
    const totalAmt = selected.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    return {
      total: rows.length,
      selectedCount: selected.length,
      duplicates,
      missingPo,
      totalAmt,
    };
  }, [rows]);

  const handleCommit = async () => {
    if (stats.selectedCount === 0) return;
    setError('');
    setCommitting(true);

    try {
      const res = await api.post('/expenses/import/commit', {
        fileName: preview?.fileName || 'excel_import.xlsx',
        importStatus,
        defaultCustomer,
        defaultPurpose,
        targetUserId: selectedTargetUserId || null,
        rows,
      });

      setCommitResult(res.data);
      if (onImportSuccess) {
        onImportSuccess(res.data);
      }
    } catch (err) {
      console.error('Import commit error:', err);
      setError(err?.response?.data?.error || 'Failed to import expenses.');
    } finally {
      setCommitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={handleClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <IconUpload size={20} />
            </div>
            <div>
              <h2 className={styles.title}>Import Team Lead Expenses (Excel)</h2>
              <p className={styles.subtitle}>
                Upload your Rydoo / Xpenditure export (.xlsx) — expenses link automatically to PO / SO reports via Order number
              </p>
            </div>
          </div>
          <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label="Close modal">
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.body}>
          {error && (
            <div className={styles.errorBanner}>
              <IconAlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          {commitResult ? (
            <div className={styles.successBox}>
              <div className={styles.successIcon}>
                <IconCheckCircle size={28} />
              </div>
              <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#0f172a' }}>
                Import Complete
              </h3>
              <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#475569' }}>
                Imported <strong>{commitResult.importedCount}</strong> expense item(s) across{' '}
                <strong>{commitResult.claimsCreated}</strong> claim(s) totaling{' '}
                <strong>
                  ₹{Number(commitResult.totalAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </strong>
                {commitResult.skippedCount > 0 && ` (${commitResult.skippedCount} duplicate/unselected skipped)`}.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => {
                    handleClose();
                    router.push('/reports/poso');
                  }}
                >
                  Open PO / SO Costing
                </button>
                <button type="button" className={styles.primaryBtn} onClick={handleClose}>
                  Done
                </button>
              </div>
            </div>
          ) : !preview ? (
            <>
              <div className={styles.bulkControls} style={{ marginBottom: 4 }}>
                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}>
                    1. Select Team Lead (Dedicate Expenses To)
                  </label>
                  <select
                    className={styles.select}
                    value={selectedTargetUserId}
                    onChange={(e) => setSelectedTargetUserId(e.target.value)}
                  >
                    <option value="">Select Team Lead...</option>
                    {targetUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                className={`${styles.dropzone} ${dragActive ? styles.dropzoneActive : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer?.files?.[0];
                  if (dropped) handleFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <div className={styles.dropIcon}>
                  <IconFileText size={24} />
                </div>
                <p className={styles.dropTitle}>
                  {uploading ? 'Parsing Excel file...' : '2. Click to select or drag & drop your .xlsx file'}
                </p>
                <p className={styles.dropHint}>
                  Reads <strong>Order number</strong> (PO / SO), <strong>Transaction date</strong>,{' '}
                  <strong>Amount</strong>, <strong>Category / Type</strong>, <strong>From / To / Distance</strong>,{' '}
                  <strong>Comment</strong>, and <strong>XpdReference</strong> (to prevent duplicate imports).
                </p>
              </div>
            </>
          ) : (
            <>
              <div className={styles.summaryGrid}>
                <div className={styles.summaryCard}>
                  <div className={styles.summaryLabel}>File Rows</div>
                  <div className={styles.summaryVal}>{stats.total}</div>
                </div>
                <div className={styles.summaryCard}>
                  <div className={styles.summaryLabel}>Ready to Import</div>
                  <div className={styles.summaryVal} style={{ color: '#166534' }}>
                    {stats.selectedCount} (₹{stats.totalAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })})
                  </div>
                </div>
                <div className={styles.summaryCard}>
                  <div className={styles.summaryLabel}>Duplicates Skipped</div>
                  <div className={styles.summaryVal} style={{ color: '#64748b' }}>
                    {stats.duplicates}
                  </div>
                </div>
                <div className={styles.summaryCard}>
                  <div className={styles.summaryLabel}>Missing PO / SO</div>
                  <div className={styles.summaryVal} style={{ color: stats.missingPo > 0 ? '#b45309' : '#0f172a' }}>
                    {stats.missingPo}
                  </div>
                </div>
              </div>

              <div className={styles.bulkControls}>
                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}>Dedicated To (Team Lead)</label>
                  <select
                    className={styles.select}
                    value={selectedTargetUserId}
                    onChange={(e) => handleTargetUserChange(e.target.value)}
                  >
                    {targetUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}>Customer (Optional Bulk Fill)</label>
                  <div className={styles.controlRow}>
                    <input
                      type="text"
                      className={styles.input}
                      placeholder="e.g. Bosch / TVS Motors"
                      value={defaultCustomer}
                      onChange={(e) => setDefaultCustomer(e.target.value)}
                    />
                    <button type="button" className={styles.applyBtn} onClick={applyBulkCustomer}>
                      Apply All
                    </button>
                  </div>
                </div>

                <div className={styles.controlGroup}>
                  <label className={styles.controlLabel}>Purpose (Optional Bulk Fill)</label>
                  <div className={styles.controlRow}>
                    <input
                      type="text"
                      className={styles.input}
                      placeholder="e.g. Breakdown Maintenance"
                      value={defaultPurpose}
                      onChange={(e) => setDefaultPurpose(e.target.value)}
                    />
                    <button type="button" className={styles.applyBtn} onClick={applyBulkPurpose}>
                      Apply All
                    </button>
                  </div>
                </div>

                <div className={styles.controlGroup} style={{ maxWidth: 250 }}>
                  <label className={styles.controlLabel}>Report Status After Import</label>
                  <select
                    className={styles.select}
                    value={importStatus}
                    onChange={(e) => setImportStatus(e.target.value)}
                  >
                    <option value="APPROVED">Approved (Show in Reports Immediately)</option>
                    <option value="PENDING">Pending Review</option>
                  </select>
                </div>
              </div>

              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          checked={stats.selectedCount > 0 && stats.selectedCount === rows.filter((r) => !r.isDuplicate && Number(r.amount) > 0).length}
                          onChange={(e) => toggleAllSelected(e.target.checked)}
                          aria-label="Select all valid rows"
                        />
                      </th>
                      <th style={{ width: 115 }}>Date & Ref</th>
                      <th style={{ width: 155 }}>User Match</th>
                      <th style={{ width: 135 }}>PO / SO No</th>
                      <th style={{ width: 130 }}>Customer</th>
                      <th style={{ width: 135 }}>Category</th>
                      <th>Purpose & Location</th>
                      <th style={{ width: 95, textAlign: 'right' }}>Amount</th>
                      <th style={{ width: 110 }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, idx) => {
                      const missingPo = !String(r.poSoNo || '').trim();
                      return (
                        <tr key={`${r.rowNumber}-${r.externalRef}`} className={r.isDuplicate ? styles.rowDuplicate : ''}>
                          <td>
                            <input
                              type="checkbox"
                              checked={Boolean(r.selected)}
                              disabled={r.isDuplicate || !(Number(r.amount) > 0)}
                              onChange={(e) => updateRow(idx, 'selected', e.target.checked)}
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{r.transactionDate || '—'}</div>
                            {r.xpdReference && <span className={styles.refCode}>{r.xpdReference}</span>}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{r.matchedUser?.name}</div>
                            <span
                              className={`${styles.userBadge} ${
                                r.matchedUser?.matchedBy === 'UPLOADER_FALLBACK' ? styles.userBadgeFallback : ''
                              }`}
                            >
                              {r.matchedUser?.matchedBy === 'MANUAL_SELECTION'
                                ? 'Dedicated'
                                : r.matchedUser?.matchedBy === 'UPLOADER_FALLBACK'
                                ? `Fallback (Excel: ${r.excelEmployee})`
                                : 'Matched'}
                            </span>
                          </td>
                          <td>
                            <input
                              type="text"
                              className={`${styles.cellInput} ${missingPo && !r.isDuplicate ? styles.cellInputWarn : ''}`}
                              value={r.poSoNo || ''}
                              placeholder="Enter PO / SO"
                              disabled={r.isDuplicate}
                              onChange={(e) => updateRow(idx, 'poSoNo', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className={styles.cellInput}
                              value={r.customer || ''}
                              placeholder="Optional customer"
                              disabled={r.isDuplicate}
                              onChange={(e) => updateRow(idx, 'customer', e.target.value)}
                            />
                          </td>
                          <td>
                            <select
                              className={styles.cellInput}
                              value={r.category || 'OTHERS'}
                              disabled={r.isDuplicate}
                              onChange={(e) => updateRow(idx, 'category', e.target.value)}
                            >
                              {CATEGORY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {r.externalCategory && (
                              <div className={styles.metaSmall}>{r.externalCategory}</div>
                            )}
                          </td>
                          <td>
                            <input
                              type="text"
                              className={styles.cellInput}
                              value={r.purpose || ''}
                              disabled={r.isDuplicate}
                              onChange={(e) => updateRow(idx, 'purpose', e.target.value)}
                            />
                            <div className={styles.metaSmall}>
                              {r.from && r.to
                                ? `${r.from.split(',')[0]} → ${r.to.split(',')[0]}${r.distance ? ` (${r.distance} ${r.unit || 'km'})` : ''}`
                                : r.location}
                            </div>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                            ₹{Number(r.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </td>
                          <td>
                            {r.isDuplicate ? (
                              <span className={styles.pillDup} title={r.duplicateReason || ''}>
                                Duplicate
                              </span>
                            ) : missingPo ? (
                              <span className={styles.pillWarn} title="No PO/SO — won't link to PO/SO Costing until filled">
                                No PO/SO
                              </span>
                            ) : (
                              <span className={styles.pillReady}>Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {!commitResult && (
          <div className={styles.footer}>
            <div style={{ fontSize: 12.5, color: '#64748b' }}>
              {preview ? (
                <>
                  File: <strong>{preview.fileName}</strong> ({preview.sheetName})
                </>
              ) : (
                'Excel (.xlsx / .xls) up to 10 MB'
              )}
            </div>
            <div className={styles.footerActions}>
              {preview && (
                <button type="button" className={styles.secondaryBtn} onClick={resetAll} disabled={committing}>
                  Choose Another File
                </button>
              )}
              <button type="button" className={styles.secondaryBtn} onClick={handleClose} disabled={committing}>
                Cancel
              </button>
              {preview && (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={committing || stats.selectedCount === 0 || !selectedTargetUserId}
                  onClick={handleCommit}
                >
                  <IconCheckCircle size={15} />
                  {committing
                    ? 'Importing...'
                    : `Import ${stats.selectedCount} Expense${stats.selectedCount === 1 ? '' : 's'} (₹${stats.totalAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })})`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

