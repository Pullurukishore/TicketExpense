'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconArrowLeft,
  IconEdit,
  IconTrash,
  IconCheckCircle,
  IconXCircle,
  IconUsers,
  IconAlertTriangle,
  IconPhone,
  IconMail,
  IconCopy,
  IconShieldCheck,
  IconBriefcase,
  IconExternalLink,
} from '@/components/icons';

const ROLE_LABEL = {
  ADMIN: 'Administrator',
  ZONE_MANAGER: 'Zone Manager (Lead)',
  ZONE_USER: 'Zone Lead',
  LEAD: 'Team Lead',
  SERVICE_PERSON: 'Service Person',
  EXPERT_HELPDESK: 'Expert Helpdesk',
};

export default function UserDetailPage({ params }) {
  const { id } = use(params);
  const router = useRouter();
  const { user: currentUser } = useAuth();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    fetchUser();
  }, [id]);

  const fetchUser = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/users/${id}`);
      setUser(res.data);
    } catch (err) {
      console.error(err);
      setError('User not found or unable to load details.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async () => {
    if (isSelf) {
      alert('You cannot deactivate your own admin account.');
      return;
    }

    try {
      const nextStatus = !user.isActive;
      await api.put(`/users/${id}`, { isActive: nextStatus });
      setUser({ ...user, isActive: nextStatus });
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update user status.');
    }
  };

  const handleDelete = async (force = false) => {
    setDeleteLoading(true);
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

  const copyEmail = (email) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: '60px 20px' }}>
        <h2>User Not Found</h2>
        <p className="text-secondary mt-2">{error || 'The requested user could not be found.'}</p>
        <button className="btn btn-primary mt-4" onClick={() => router.push('/expenses/users')}>
          Return to Users Directory
        </button>
      </div>
    );
  }

  const isSelf = currentUser?.id === parseInt(id, 10);
  const avatarClass =
    user.role === 'ADMIN'
      ? styles.avatarAdmin
      : user.role === 'LEAD'
      ? styles.avatarLead
      : styles.avatarSP;

  return (
    <div className={`page-container ${styles.container}`}>
      {/* Top Breadcrumb & Action Bar */}
      <div className={styles.topBar}>
        <div className={styles.breadcrumb}>
          <button className={styles.backBtn} onClick={() => router.push('/expenses/users')}>
            <IconArrowLeft size={15} />
            <span>Back to Users</span>
          </button>
          <span className={styles.breadcrumbCurrent}>/ {user.name}</span>
        </div>

        <div className={styles.topActions}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => router.push(`/expenses/users/${id}/edit`)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconEdit size={14} /> Edit Profile
          </button>
          {!isSelf && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setShowDeleteModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconTrash size={14} /> Delete
            </button>
          )}
        </div>
      </div>

      {/* Hero Profile Banner */}
      <div className={styles.heroCard}>
        <div className={`${styles.avatar} ${avatarClass}`}>
          {user.name.charAt(0).toUpperCase()}
        </div>

        <div className={styles.heroDetails}>
          <div className={styles.heroTitleRow}>
            <h1>{user.name}</h1>
            {isSelf && <span className={styles.selfBadge}>You</span>}

            {user.role === 'ADMIN' && (
              <span className={styles.roleBadgeAdmin}>
                <IconShieldCheck size={14} /> Administrator
              </span>
            )}
            {user.role === 'LEAD' && (
              <span className={styles.roleBadgeLead}>
                <IconBriefcase size={14} /> Team Lead
              </span>
            )}
            {user.role === 'SERVICE_PERSON' && (
              <span className={styles.roleBadgeSP}>
                <IconUsers size={14} /> Service Person
              </span>
            )}

            <span className={`${styles.statusPill} ${user.isActive ? styles.statusActive : styles.statusInactive}`}>
              <span className={styles.statusDot} />
              {user.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>

          <div className={styles.metaRow}>
            <div className={styles.metaItem}>
              <IconMail size={14} />
              <a href={`mailto:${user.email}`} className={styles.metaLink}>
                {user.email}
              </a>
              <button
                type="button"
                className={styles.copyBtn}
                onClick={() => copyEmail(user.email)}
                title={copiedEmail ? 'Copied!' : 'Copy email'}
              >
                {copiedEmail ? (
                  <IconCheckCircle size={13} style={{ color: '#10b981' }} />
                ) : (
                  <IconCopy size={13} />
                )}
              </button>
            </div>

            {user.phone && (
              <div className={styles.metaItem}>
                <IconPhone size={14} />
                <a href={`tel:${user.phone}`} className={styles.metaLink}>
                  {user.phone}
                </a>
              </div>
            )}

            <div className={styles.metaItem}>
              <span>Joined {new Date(user.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
            </div>
          </div>
        </div>

        {!isSelf && (
          <div className={styles.heroRightAction}>
            <button
              type="button"
              className={`btn btn-sm ${user.isActive ? 'btn-ghost' : 'btn-primary'}`}
              onClick={handleToggleStatus}
              title={user.isActive ? 'Deactivate user' : 'Activate user'}
            >
              {user.isActive ? 'Deactivate Account' : 'Activate Account'}
            </button>
          </div>
        )}
      </div>

      {/* KPI Stats Row */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconClaims}`}>
            <IconBriefcase size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Claims Submitted</span>
            <span className={styles.kpiVal}>{user._count?.claims || 0}</span>
          </div>
        </div>

        {user.role === 'LEAD' && (
          <div className={styles.kpiCard}>
            <div className={`${styles.kpiIconBox} ${styles.kpiIconTeam}`}>
              <IconUsers size={20} />
            </div>
            <div className={styles.kpiInfo}>
              <span className={styles.kpiLabel}>Team Members</span>
              <span className={styles.kpiVal} style={{ color: '#8b5cf6' }}>
                {user._count?.teamMembers || 0}
              </span>
            </div>
          </div>
        )}

        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconApprovals}`}>
            <IconCheckCircle size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Approvals Handled</span>
            <span className={styles.kpiVal} style={{ color: '#059669' }}>
              {user._count?.approvals || 0}
            </span>
          </div>
        </div>
      </div>

      {/* Details Grid: Account Info & Organization */}
      <div className={styles.detailsGrid}>
        {/* Profile & Contact Card */}
        <div className={styles.sectionCard}>
          <div className={styles.cardHeader}>
            <h3>
              <IconUsers size={18} /> Identity & Contact Information
            </h3>
          </div>
          <div className={styles.infoList}>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Full Name</span>
              <span className={styles.infoValue}>{user.name}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Email Address</span>
              <span className={styles.infoValue}>
                <a href={`mailto:${user.email}`} className={styles.metaLink}>
                  {user.email}
                </a>
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Contact Phone</span>
              <span className={styles.infoValue}>
                {user.phone ? (
                  <a href={`tel:${user.phone}`} className={styles.metaLink}>
                    {user.phone}
                  </a>
                ) : (
                  <span className="text-secondary">— Not Provided —</span>
                )}
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Account Status</span>
              <span className={styles.infoValue}>
                {user.isActive ? (
                  <span style={{ color: '#059669', fontWeight: 700 }}>● Active</span>
                ) : (
                  <span style={{ color: '#64748b', fontWeight: 700 }}>○ Inactive</span>
                )}
              </span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Member Since</span>
              <span className={styles.infoValue}>
                {new Date(user.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
            </div>
          </div>
        </div>

        {/* Role & Organizational Hierarchy */}
        <div className={styles.sectionCard}>
          <div className={styles.cardHeader}>
            <h3>
              <IconShieldCheck size={18} /> Role & Organizational Hierarchy
            </h3>
          </div>
          <div className={styles.infoList}>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Assigned Role</span>
              <span className={styles.infoValue}>
                <strong>{ROLE_LABEL[user.role] || user.role}</strong>
              </span>
            </div>

            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Reporting Manager / Lead</span>
              <span className={styles.infoValue}>
                {user.lead ? (
                  <button
                    type="button"
                    className={styles.leadLinkBtn}
                    onClick={() => router.push(`/expenses/users/${user.lead.id}`)}
                    title="View Assigned Team Lead profile"
                  >
                    <span>↳ {user.lead.name}</span>
                    <IconExternalLink size={13} />
                  </button>
                ) : user.role === 'LEAD' ? (
                  <span>Direct Team Lead</span>
                ) : user.role === 'ADMIN' ? (
                  <span>System Executive (Direct)</span>
                ) : (
                  <span className="text-secondary">— Direct (No Lead) —</span>
                )}
              </span>
            </div>

            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Access Permissions</span>
              <span className={styles.infoValue}>
                {user.role === 'ADMIN' && 'Full System & User Management'}
                {user.role === 'LEAD' && 'Team Approvals & Expense Verification'}
                {user.role === 'SERVICE_PERSON' && 'Claim Filing & Advance Requests'}
              </span>
            </div>

            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Last Profile Update</span>
              <span className={styles.infoValue}>
                {user.updatedAt
                  ? new Date(user.updatedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Full Width Team Table for Leads */}
      {user.role === 'LEAD' && (
        <div className={styles.teamSectionCard}>
          <div className={styles.teamHeader}>
            <h3>
              <IconUsers size={18} /> Assigned Team Members
            </h3>
            <span className={styles.teamCountBadge}>
              {user.teamMembers?.length || 0} Engineer{user.teamMembers?.length !== 1 ? 's' : ''}
            </span>
          </div>

          {!user.teamMembers || user.teamMembers.length === 0 ? (
            <div className={styles.emptyTeamState}>
              <IconUsers size={40} />
              <p>No service engineers currently assigned to this Team Lead.</p>
            </div>
          ) : (
            <div className={styles.teamTableContainer}>
              <table className={styles.teamTable}>
                <thead>
                  <tr>
                    <th>Engineer Name</th>
                    <th>Email Address</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {user.teamMembers.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => router.push(`/expenses/users/${m.id}`)}
                    >
                      <td>
                        <div className={styles.memberCell}>
                          <div className={styles.memberAvatar}>
                            {m.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className={styles.memberName}>{m.name}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={styles.memberEmail}>{m.email}</span>
                      </td>
                      <td>
                        <span className={styles.roleBadgeSP}>Service Person</span>
                      </td>
                      <td>
                        <span className={`${styles.statusPill} ${m.isActive ? styles.statusActive : styles.statusInactive}`}>
                          <span className={styles.statusDot} />
                          {m.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          href={`/expenses/users/${m.id}`}
                          className="btn btn-ghost btn-sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          View Profile &rarr;
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
                <p>Are you sure you want to remove {user.name}?</p>
              </div>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.warningNote}>
                <strong>Audit Compliance:</strong> If this user has submitted or approved expense claims or advances, hard-deleting the record is blocked to maintain accounting audit integrity.
              </div>
              <p style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 10 }}>
                Choose <strong>Safely Deactivate</strong> to block sign-in while preserving records, or <strong>Force Permanent Delete</strong> to purge all data.
              </p>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowDeleteModal(false)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleDelete(false)}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Processing...' : 'Safely Deactivate'}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleDelete(true)}
                disabled={deleteLoading}
              >
                {deleteLoading ? 'Deleting...' : 'Force Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
