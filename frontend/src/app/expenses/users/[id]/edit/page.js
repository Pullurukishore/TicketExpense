'use client';

import { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft, IconCheckCircle, IconTrash, IconLock,
  IconUsers, IconAlertTriangle, IconShieldCheck
} from '@/components/icons';

const ROLE_OPTIONS = [
  { value: 'SERVICE_PERSON', label: 'Service Person', desc: 'Can submit expense claims and track reimbursements' },
  { value: 'ZONE_MANAGER', label: 'Zone Manager (Lead)', desc: 'Can approve or reject expense claims for assigned service engineers' },
  { value: 'ZONE_USER', label: 'Zone Lead', desc: 'Can approve or reject expense claims for assigned service engineers' },
  { value: 'ADMIN', label: 'Administrator', desc: 'Full access to user management, approvals, reports, and system settings' },
];

export default function EditUserPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { user: currentUser } = useAuth();

  const [userData, setUserData] = useState(null);
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Form fields
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    employeeCode: '',
    role: 'SERVICE_PERSON',
    leadId: '',
    zone: '',
    isActive: true,
    newPassword: '',
  });

  useEffect(() => {
    fetchData();
  }, [id]);

  const fetchData = async () => {
    setLoading(true);
    setError('');
    try {
      const [userRes, allUsersRes] = await Promise.all([
        api.get(`/users/${id}`),
        api.get('/users'),
      ]);

      const u = userRes.data;
      setUserData(u);
      setFormData({
        name: u.name || '',
        email: u.email || '',
        phone: u.phone || '',
        employeeCode: u.employeeCode || '',
        role: u.role || 'SERVICE_PERSON',
        leadId: u.leadId ? String(u.leadId) : '',
        zone: u.zone || '',
        isActive: u.isActive !== false,
        newPassword: '',
      });

      // Filter other leads (excluding self)
      const list = Array.isArray(allUsersRes.data) ? allUsersRes.data : (allUsersRes.data?.users || []);
      setLeads(list.filter((x) => (x.role === 'LEAD' || x.role === 'ZONE_MANAGER' || x.role === 'ZONE_USER') && x.id !== parseInt(id)));
    } catch (err) {
      console.error(err);
      setError('Failed to load user details.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        employeeCode: formData.employeeCode.trim(),
        role: formData.role,
        leadId: formData.leadId ? parseInt(formData.leadId) : null,
        zone: formData.zone ? formData.zone.trim() : null,
        isActive: formData.isActive,
      };

      if (formData.newPassword.trim().length > 0) {
        payload.password = formData.newPassword.trim();
      }

      await api.put(`/users/${id}`, payload);
      setSuccess('User updated successfully!');
      setTimeout(() => {
        router.push('/expenses/users');
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (force = false) => {
    setDeleteLoading(true);
    setError('');
    try {
      const res = await api.delete(`/users/${id}${force ? '?force=true' : ''}`);
      setShowDeleteModal(false);
      alert(res.data.message || 'User deleted successfully.');
      router.push('/expenses/users');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete user.');
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  const isSelf = currentUser?.id === parseInt(id);

  return (
    <div className={styles.editPageContainer}>
      {/* Top Breadcrumb & Navigation */}
      <div className={styles.topBar}>
        <button className={styles.backBtn} onClick={() => router.push('/expenses/users')}>
          <IconArrowLeft size={16} />
          <span>Back to Users</span>
        </button>
        <div className={styles.breadcrumbs}>
          <span>Users</span> / <span>{userData?.name}</span> / <strong>Edit</strong>
        </div>
      </div>

      {/* Header Banner */}
      <div className={styles.headerCard}>
        <div className={styles.avatarLarge}>
          {userData?.name?.charAt(0)?.toUpperCase()}
        </div>
        <div className={styles.headerInfo}>
          <div className={styles.headerNameRow}>
            <h1>{userData?.name}</h1>
            <span className={`badge ${userData?.role === 'ADMIN' ? 'badge-paid' : userData?.role === 'LEAD' ? 'badge-approved' : 'badge-pending'}`}>
              {userData?.role?.replace('_', ' ')}
            </span>
            <span className={`${styles.statusBadge} ${formData.isActive ? styles.statusActive : styles.statusInactive}`}>
              <span className={styles.statusDot} />
              {formData.isActive ? 'Active Account' : 'Deactivated'}
            </span>
          </div>
          <p className={styles.headerSub}>
            Employee Code: <code>{userData?.employeeCode}</code> • Email: {userData?.email}
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 20 }}>
          <span>⚠️</span> {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success" style={{ marginBottom: 20 }}>
          <span>✓</span> {success}
        </div>
      )}

      <form onSubmit={handleUpdate} className={styles.editForm}>
        {/* Section 1: General Details */}
        <div className={styles.formSection}>
          <div className={styles.sectionHeader}>
            <h3>General Information</h3>
            <p>Update personal contact and employment information</p>
          </div>

          <div className={styles.grid2}>
            <div className="form-group">
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                className="form-input"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                placeholder="e.g. Elena Vance"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Employee Code *</label>
              <input
                type="text"
                className="form-input"
                value={formData.employeeCode}
                onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })}
                required
                placeholder="e.g. KDX-SP-001"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input
                type="email"
                className="form-input"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                placeholder="name@kardex.com"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Phone Number</label>
              <input
                type="tel"
                className="form-input"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+91 98765 43210"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Role & Hierarchy Assignment */}
        <div className={styles.formSection}>
          <div className={styles.sectionHeader}>
            <h3>Role & Team Assignment</h3>
            <p>Define permissions and reporting line within Kardex</p>
          </div>

          <div className={styles.roleGrid}>
            {ROLE_OPTIONS.map((opt) => (
              <div
                key={opt.value}
                className={`${styles.roleCard} ${formData.role === opt.value ? styles.roleCardActive : ''}`}
                onClick={() => setFormData({ ...formData, role: opt.value })}
              >
                <div className={styles.roleRadio}>
                  <input
                    type="radio"
                    name="role"
                    checked={formData.role === opt.value}
                    onChange={() => setFormData({ ...formData, role: opt.value })}
                  />
                </div>
                <div>
                  <div className={styles.roleTitle}>{opt.label}</div>
                  <div className={styles.roleDesc}>{opt.desc}</div>
                </div>
              </div>
            ))}
          </div>

          {formData.role === 'SERVICE_PERSON' && (
            <div className="form-group mt-4" style={{ maxWidth: 440 }}>
              <label className="form-label">Assigned Team Lead</label>
              <select
                className="form-select"
                value={formData.leadId}
                onChange={(e) => setFormData({ ...formData, leadId: e.target.value })}
              >
                <option value="">— Unassigned (No Lead) —</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-secondary mt-1" style={{ display: 'block' }}>
                Claims submitted by this engineer will be routed to this Lead for first-tier approval.
              </span>
            </div>
          )}

          <div className="form-group mt-4" style={{ maxWidth: 440 }}>
            <label className="form-label">Operating Zone / Region</label>
            <select
              className="form-select"
              value={formData.zone}
              onChange={(e) => setFormData({ ...formData, zone: e.target.value })}
            >
              <option value="">— Unassigned (No Zone) —</option>
              <option value="South">South Zone</option>
              <option value="North">North Zone</option>
              <option value="West">West Zone</option>
              <option value="East">East Zone</option>
              <option value="Central">Central Zone</option>
            </select>
            <span className="text-xs text-secondary mt-1" style={{ display: 'block' }}>
              Used for regional expense filtering and zonal project costing reports.
            </span>
          </div>
        </div>

        {/* Section 3: Status Toggle */}
        <div className={styles.formSection}>
          <div className={styles.sectionHeader}>
            <h3>Account Access Status</h3>
            <p>Control whether this user can sign in to the Kardex Expense portal</p>
          </div>

          <div className={styles.toggleRow}>
            <div>
              <strong>Active Account</strong>
              <p className="text-secondary text-sm">
                When deactivated, the user cannot log in, but their financial claim history is preserved.
              </p>
            </div>
            <label className={styles.switch}>
              <input
                type="checkbox"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                disabled={isSelf}
              />
              <span className={styles.slider}></span>
            </label>
          </div>
          {isSelf && (
            <span className="text-xs text-secondary mt-2" style={{ display: 'block' }}>
              You cannot deactivate your own active admin account.
            </span>
          )}
        </div>

        {/* Section 4: Password Reset */}
        <div className={styles.formSection}>
          <div className={styles.sectionHeader}>
            <h3>Security & Password Reset</h3>
            <p>Optionally set a new password for this account</p>
          </div>

          <div className="form-group" style={{ maxWidth: 440 }}>
            <label className="form-label">New Password (optional)</label>
            <input
              type="password"
              className="form-input"
              value={formData.newPassword}
              onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
              placeholder="Leave blank to keep current password"
            />
            <span className="text-xs text-secondary mt-1" style={{ display: 'block' }}>
              Minimum 6 characters. If entered, user must use this new password on next sign in.
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className={styles.formActions}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => router.push('/users')}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={submitting}
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></span>
                Saving Changes...
              </span>
            ) : (
              'Save Changes'
            )}
          </button>
        </div>
      </form>

      {/* Danger Zone */}
      {!isSelf && (
        <div className={styles.dangerZone}>
          <div className={styles.dangerInfo}>
            <div className={styles.dangerIcon}>
              <IconAlertTriangle size={22} />
            </div>
            <div>
              <h4 className={styles.dangerTitle}>Delete or Deactivate Account</h4>
              <p className={styles.dangerSub}>
                Permanently delete this user, or safely deactivate their access to maintain audit integrity.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setShowDeleteModal(true)}
          >
            <IconTrash size={16} /> Delete User
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className={styles.modalOverlay} onClick={() => setShowDeleteModal(false)}>
          <div className={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div className={styles.modalAlertIcon}>
                <IconTrash size={24} />
              </div>
              <div>
                <h3>Delete User Account</h3>
                <p>Are you sure you want to delete {userData?.name}?</p>
              </div>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.warningNote}>
                <strong>Audit Notice:</strong> If this user has submitted or approved expense claims,
                deleting them would normally violate financial audit requirements.
              </div>
              <p className="text-sm text-secondary mt-2">
                Choose <strong>Deactivate</strong> to preserve financial audit logs while blocking login,
                or <strong>Force Delete</strong> to permanently remove all records.
              </p>
            </div>

            <div className={styles.modalActions}>
              <button
                className="btn btn-ghost"
                onClick={() => setShowDeleteModal(false)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => handleDelete(false)}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Processing...' : 'Safely Deactivate'}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => handleDelete(true)}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Deleting...' : 'Force Permanent Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
