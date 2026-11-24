'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft,
  IconAdvances,
  IconCheckCircle,
  IconFileText,
  IconAlertTriangle,
  IconClock,
  IconBuilding,
  IconMapPin,
} from '@/components/icons';

const SITE_PURPOSES = [
  'Breakdown Maintenance',
  'Preventive Maintenance (AMC)',
  'Installation & Commissioning',
  'Relocation / Re-installation',
  'Software / PLC Upgrade',
  'Customer Training',
  'Warranty Service',
  'Site Survey & Inspection',
  'Spare Parts Replacement',
  'Other',
];

export default function NewAdvancePage() {
  const router = useRouter();
  const { user } = useAuth();

  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Form fields
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [customPurpose, setCustomPurpose] = useState('');
  const [customer, setCustomer] = useState('');
  const [location, setLocation] = useState('');
  const [ticketNo, setTicketNo] = useState('');
  const [notes, setNotes] = useState('');
  const [requestedDate, setRequestedDate] = useState(
    new Date().toISOString().split('T')[0]
  );

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/expenses/advances');
    }
  };

  const validate = () => {
    const errors = {};

    const numericAmount = parseFloat(amount);
    if (!amount || isNaN(numericAmount) || numericAmount <= 0) {
      setError('Please enter a valid advance amount greater than ₹0.');
      errors.amount = true;
      setFieldErrors(errors);
      return false;
    }

    if (!requestedDate) {
      setError('Please select a date for the advance request.');
      errors.requestedDate = true;
      setFieldErrors(errors);
      return false;
    }

    const finalPurpose = purpose === 'Other' ? customPurpose.trim() : purpose.trim();
    if (!purpose) {
      setError('Purpose is required. Please select the purpose of advance.');
      errors.purpose = true;
      setFieldErrors(errors);
      return false;
    }

    if (purpose === 'Other' && !finalPurpose) {
      setError('Please specify custom purpose.');
      errors.purpose = true;
      setFieldErrors(errors);
      return false;
    }

    setFieldErrors({});
    return true;
  };

  const handleSubmit = async (saveAsDraft = false) => {
    if (!validate()) return;

    setError('');
    setLoading(true);

    try {
      const finalPurpose = purpose === 'Other' ? customPurpose.trim() : purpose.trim();
      const payload = {
        amount: parseFloat(amount),
        purpose: finalPurpose,
        customer: customer.trim() || null,
        location: location.trim() || null,
        ticketNo: ticketNo.trim() || null,
        notes: notes.trim() || null,
        requestedDate,
      };

      const res = await api.post('/advances', payload);

      if (!saveAsDraft) {
        await api.post(`/advances/${res.data.id}/submit`);
      }

      router.push('/expenses/advances');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save advance request.');
    } finally {
      setLoading(false);
    }
  };

  const parsedAmount = parseFloat(amount) || 0;



  return (
    <div className={styles.pageWrapper}>
      {/* Top Navigation Bar */}
      <div className={styles.topNav}>
        <button type="button" className={styles.backBtn} onClick={handleBack}>
          <IconArrowLeft size={16} />
          <span>Back to Advances</span>
        </button>

        <div className={styles.topNavRight}>
          <span className={styles.claimStatusBadge}>
            <IconAdvances size={13} style={{ marginRight: 5, color: '#4f46e5' }} />
            New Advance Request
          </span>
        </div>
      </div>

      {/* Main Full-Width Form Card */}
      <div className={styles.layoutGrid}>
        <div className={styles.formCard}>
          {/* Form Header */}
          <div className={styles.formHeader}>
            <div>
              <h1 className={styles.formTitle}>New Advance Request</h1>
              <p className={styles.formSubtitle}>
                Request an upfront cash advance for site visits, travel, accommodation, or operational needs.
              </p>
            </div>

            {/* Live Advance Summary Pill */}
            <div className={styles.headerSummaryPill}>
              <span className={styles.reimbursableBadge}>Cash Advance</span>
              <div className={styles.headerTotalBox}>
                <span className={styles.headerTotalLabel}>Total:</span>
                <span className={styles.headerAmountVal}>
                  ₹{parsedAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* Error Alert */}
          {error && (
            <div className={styles.errorAlert}>
              <IconAlertTriangle size={18} />
              <span>{error}</span>
            </div>
          )}

          {/* ================= SECTION 1: ADVANCE DETAILS ================= */}
          <div className={styles.formSection}>
            <div className={styles.formSectionHeader}>
              <div className={styles.formSectionHeaderLeft}>
                <span className={styles.sectionNumberBadge}>1</span>
                <div>
                  <h2 className={styles.sectionTitle}>Advance Details</h2>
                  <p className={styles.sectionSubtitle}>
                    Specify requested amount, purpose, and date
                  </p>
                </div>
              </div>
            </div>

            {/* Field: Amount */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>
                  Advance Amount <span className={styles.requiredStar}>*</span>
                </label>
                <span className={styles.fieldSublabel}>Requested cash amount</span>
              </div>
              <div className={styles.inputCol}>
                <div className={styles.amountInputWrapper}>
                  <span className={styles.amountCurrencyPrefix}>₹</span>
                  <input
                    type="number"
                    className={`${styles.amountInputField} ${fieldErrors.amount ? styles.inputError : ''}`}
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setError('');
                      setFieldErrors((prev) => ({ ...prev, amount: false }));
                    }}
                    min="1"
                    step="0.01"
                  />
                </div>

                {fieldErrors.amount && (
                  <div className={styles.fieldErrorText}>
                    <IconAlertTriangle size={14} /> Please enter a valid amount greater than ₹0
                  </div>
                )}
              </div>
            </div>

            {/* Field: Date */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>
                  Date Required <span className={styles.requiredStar}>*</span>
                </label>
                <span className={styles.fieldSublabel}>When is this advance needed?</span>
              </div>
              <div className={styles.inputCol}>
                <input
                  type="date"
                  className={`${styles.dateInput} ${fieldErrors.requestedDate ? styles.inputError : ''}`}
                  value={requestedDate}
                  onChange={(e) => {
                    setRequestedDate(e.target.value);
                    setError('');
                    setFieldErrors((prev) => ({ ...prev, requestedDate: false }));
                  }}
                />
                {fieldErrors.requestedDate && (
                  <div className={styles.fieldErrorText}>
                    <IconAlertTriangle size={14} /> Please choose a required date
                  </div>
                )}
              </div>
            </div>

            {/* Field: Purpose / Reason (Dropdown matching Expense New Page) */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>
                  Purpose / Reason <span className={styles.requiredStar}>*</span>
                </label>
                <span className={styles.fieldSublabel}>Visit reason or advance purpose</span>
              </div>
              <div className={styles.inputCol}>
                <div className={styles.selectWrapper}>
                  <select
                    className={`${styles.selectInput} ${fieldErrors.purpose ? styles.inputError : ''}`}
                    value={purpose}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPurpose(val);
                      setError('');
                      if (fieldErrors.purpose) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.purpose;
                          return next;
                        });
                      }
                    }}
                    required
                  >
                    <option value="" disabled>-- Select Purpose / Reason --</option>
                    {SITE_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                {purpose === 'Other' && (
                  <div style={{ marginTop: 10 }}>
                    <input
                      type="text"
                      placeholder="Please specify custom purpose..."
                      className={`${styles.textInput} ${fieldErrors.purpose ? styles.inputError : ''}`}
                      value={customPurpose}
                      onChange={(e) => {
                        setCustomPurpose(e.target.value);
                        setError('');
                        if (fieldErrors.purpose) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.purpose;
                            return next;
                          });
                        }
                      }}
                      autoFocus
                    />
                  </div>
                )}

                {fieldErrors.purpose && (
                  <div className={styles.fieldErrorText}>
                    <IconAlertTriangle size={14} /> Purpose is required. Please select or specify a reason.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className={styles.formSectionDivider} />

          {/* ================= SECTION 2: SITE & JOB ALLOCATION ================= */}
          <div className={styles.formSection}>
            <div className={styles.formSectionHeader}>
              <div className={styles.formSectionHeaderLeft}>
                <span className={styles.sectionNumberBadge}>2</span>
                <div>
                  <h2 className={styles.sectionTitle}>Site & Job Allocation</h2>
                  <p className={styles.sectionSubtitle}>
                    Optional customer details and job ticket association
                  </p>
                </div>
              </div>
            </div>

            {/* Field: Customer */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>Customer / Client</label>
                <span className={styles.fieldSublabel}>Client or facility name</span>
              </div>
              <div className={styles.inputCol}>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="e.g., TVS Motor Company, Foxconn, Tata Motors"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                />
              </div>
            </div>

            {/* Field: Location */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>Location / Site</label>
                <span className={styles.fieldSublabel}>City, plant, or installation site</span>
              </div>
              <div className={styles.inputCol}>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="e.g., Sriperumbudur Plant, Chennai"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
            </div>

            {/* Field: Ticket No */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>Ticket / Job No</label>
                <span className={styles.fieldSublabel}>Service request or work order reference</span>
              </div>
              <div className={styles.inputCol}>
                <input
                  type="text"
                  className={styles.textInput}
                  placeholder="e.g., TKT-2026-089"
                  value={ticketNo}
                  onChange={(e) => setTicketNo(e.target.value)}
                />
              </div>
            </div>

            {/* Field: Notes */}
            <div className={styles.formRow}>
              <div className={styles.labelCol}>
                <label className={styles.fieldLabel}>Additional Notes</label>
                <span className={styles.fieldSublabel}>Context or remarks for the approver</span>
              </div>
              <div className={styles.inputCol}>
                <textarea
                  className={styles.textareaInput}
                  placeholder="Any additional notes, itinerary breakdown, or emergency context..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                />
              </div>
            </div>
          </div>

          {/* Desktop Bottom Action Buttons */}
          <div className={styles.formActions}>
            <button
              type="button"
              className={styles.submitBtn}
              onClick={() => handleSubmit(false)}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                  Submitting...
                </>
              ) : (
                <>
                  <IconCheckCircle size={16} />
                  Submit for Approval
                </>
              )}
            </button>

            <button
              type="button"
              className={styles.saveBtn}
              onClick={() => handleSubmit(true)}
              disabled={loading}
            >
              <IconFileText size={16} />
              Save as Draft
            </button>

            <button
              type="button"
              className={styles.cancelBtn}
              onClick={handleBack}
              disabled={loading}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>

      {/* ================= MOBILE STICKY FLOATING ACTION BAR ================= */}
      <div className={styles.stickyMobileBar}>
        <div className={styles.stickyMobileTotal}>
          <span className={styles.stickyTotalLabel}>Total Advance</span>
          <span className={styles.stickyTotalVal}>
            ₹{parsedAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </span>
        </div>

        <div className={styles.stickyMobileBtns}>
          <button
            type="button"
            className={styles.stickyDraftBtn}
            onClick={() => handleSubmit(true)}
            disabled={loading}
          >
            Draft
          </button>
          <button
            type="button"
            className={styles.stickySubmitBtn}
            onClick={() => handleSubmit(false)}
            disabled={loading}
          >
            {loading ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </div>
    </div>
  );
}
