'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, Upload, Check, AlertCircle, ArrowLeft, Users, Clock } from 'lucide-react';

import api from '@/lib/api/axios';

export default function ExpenseExcelImportPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [importStatus, setImportStatus] = useState<string>('APPROVED');
  const [previewData, setPreviewData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => {
    loadTargetsAndHistory();
  }, []);

  async function loadTargetsAndHistory() {
    try {
      const [targetsRes, historyRes] = await Promise.all([
        api.get('/expenses/import/targets').catch(() => ({ data: { users: [] } })),
        api.get('/expenses/import/history').catch(() => ({ data: { batches: [] } })),
      ]);
      setLeads(targetsRes.data?.users || []);
      setHistory(historyRes.data?.batches || []);
    } catch (err) {
      console.error(err);
    }
  }

  async function handlePreview(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return alert('Please select an Excel file');
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append('file', file);
      if (targetUserId) formData.append('targetUserId', targetUserId);

      const res = await api.post('/expenses/import/preview', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreviewData(res.data);
    } catch (err: any) {
      alert(err.response?.data?.error || err.message || 'Import preview failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    if (!previewData) return;
    try {
      setCommitting(true);
      await api.post('/expenses/import/commit', {
        fileName: file?.name || 'excel_import.xlsx',
        importStatus,
        claims: previewData.claims,
        summary: previewData.summary,
      });

      alert('Excel import completed successfully!');
      router.push('/expenses');
    } catch (err: any) {
      alert(err.response?.data?.error || err.message || 'Failed to commit import');
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Excel Bulk Expense Import</h2>
          <p className="text-sm text-gray-400">Import bulk claims exported from Rydoo / Xpenditure / Excel sheets</p>
        </div>
      </div>

      {/* Upload Form Box */}
      <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl space-y-4">
        <form onSubmit={handlePreview} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">Select Excel Sheet (.xlsx / .xls)</label>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)}
                className="w-full bg-[#0d1117] border border-gray-700 rounded-xl px-3 py-2 text-sm text-white file:mr-4 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
              />
            </div>

            {leads.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">Assign To Team Lead / Person (Optional)</label>
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full bg-[#0d1117] border border-gray-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="">Auto-match by Employee Name / Code</option>
                  {leads.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.employeeCode || u.email})</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-gray-400">Supported formats: Rydoo exports, Kardex monthly sheets, standard Excel files.</span>
            <button
              type="submit"
              disabled={loading || !file}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-all disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {loading ? 'Analyzing Sheet...' : 'Upload & Preview'}
            </button>
          </div>
        </form>
      </div>

      {/* Preview Section */}
      {previewData && (
        <div className="bg-[#161b22] border border-gray-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-800 pb-4">
            <div>
              <h3 className="text-lg font-bold text-white">Import Preview</h3>
              <p className="text-xs text-gray-400">
                Found {previewData.summary?.totalRows || 0} rows across {previewData.claims?.length || 0} distinct claims (Total: ₹{(previewData.summary?.totalAmount || 0).toLocaleString()})
              </p>
            </div>
            <div className="flex items-center gap-3">
              <select
                value={importStatus}
                onChange={(e) => setImportStatus(e.target.value)}
                className="bg-[#0d1117] border border-gray-700 rounded-xl px-3 py-1.5 text-xs text-white"
              >
                <option value="APPROVED">Import as APPROVED</option>
                <option value="PENDING">Import as PENDING Approval</option>
                <option value="DRAFT">Import as DRAFT</option>
              </select>
              <button
                disabled={committing}
                onClick={handleCommit}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-600/20 disabled:opacity-50"
              >
                {committing ? 'Importing Claims...' : 'Confirm & Commit Import'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-[#0f141c] text-gray-400 sticky top-0">
                <tr>
                  <th className="p-3">Claim Date</th>
                  <th className="p-3">Assigned User</th>
                  <th className="p-3">Customer & Site</th>
                  <th className="p-3">Items Count</th>
                  <th className="p-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {previewData.claims?.map((c: any, i: number) => (
                  <tr key={i} className="hover:bg-gray-800/30">
                    <td className="p-3">{c.claimDate}</td>
                    <td className="p-3 font-semibold text-white">{c.submitterName || 'Auto-matched'}</td>
                    <td className="p-3">{c.customer || '—'} {c.location ? `(${c.location})` : ''}</td>
                    <td className="p-3">{c.items?.length || 0} items</td>
                    <td className="p-3 font-mono text-right text-indigo-300 font-semibold">₹{(c.totalAmount || 0).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
