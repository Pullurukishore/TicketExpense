'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuth } from '@/lib/auth';
import styles from './page.module.css';
import {
  IconPlus,
  IconX,
  IconEdit,
  IconTrash,
  IconSearch,
  IconUsers,
  IconCheckCircle,
  IconXCircle,
  IconAlertTriangle,
  IconPhone,
  IconMail,
  IconCopy,
  IconDownload,
  IconEye,
  IconShieldCheck,
  IconBriefcase,
  IconExternalLink,
} from '@/components/icons';

const ROLE_LABEL = {
  SERVICE_PERSON: 'Service Person',
  ZONE_MANAGER: 'Zone Manager (Lead)',
  ZONE_USER: 'Zone Lead',
  LEAD: 'Team Lead',
  ADMIN: 'Admin',
  EXPERT_HELPDESK: 'Expert Helpdesk',
};

export default function UsersPage() {
  const router = useRouter();
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Filters & Controls
  const [filter, setFilter] = useState('ALL'); // ALL | SERVICE_PERSON | LEAD | ADMIN | ACTIVE | INACTIVE
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [copiedEmail, setCopiedEmail] = useState(null);

  // Sorting
  const [sortField, setSortField] = useState('name');
  const [sortDirection, setSortDirection] = useState('asc'); // 'asc' | 'desc'

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Delete modal state
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // New user form state
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: 'raydoo123',
    role: 'SERVICE_PERSON',
    employeeCode: '',
    leadId: '',
    zone: '',
  });
  const [formError, setFormError] = useState('');
  const [formLoading, setFormLoading] = useState(false);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      const res = await api.get('/users');
      const list = Array.isArray(res.data) ? res.data : (res.data?.users || []);
      setUsers(list);
      setLeads(list.filter((u) => u.role === 'LEAD' || u.role === 'ZONE_MANAGER' || u.role === 'ZONE_USER'));
    } catch (err) {
      console.error('Failed to fetch users:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormLoading(true);

    try {
      await api.post('/users', {
        ...form,
        email: form.email.trim(),
        name: form.name.trim(),
        employeeCode: form.employeeCode.trim(),
        leadId: form.leadId ? parseInt(form.leadId, 10) : null,
        zone: form.zone ? form.zone.trim() : null,
      });

      setShowCreateModal(false);
      setForm({
        name: '',
        email: '',
        phone: '',
        password: 'raydoo123',
        role: 'SERVICE_PERSON',
        employeeCode: '',
        leadId: '',
        zone: '',
      });
      fetchUsers();
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to create user');
    } finally {
      setFormLoading(false);
    }
  };

  const handleToggleStatus = async (user, e) => {
    e.stopPropagation();
    if (currentUser?.id === user.id) {
      alert('You cannot deactivate your own admin account.');
      return;
    }

    try {
      const nextStatus = !user.isActive;
      await api.put(`/users/${user.id}`, { isActive: nextStatus });
      setUsers(users.map((u) => (u.id === user.id ? { ...u, isActive: nextStatus } : u)));
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update user status.');
    }
  };

  const handleDelete = async (force = false) => {
    if (!userToDelete) return;
    setDeleteLoading(true);

    try {
      const res = await api.delete(`/users/${userToDelete.id}${force ? '?force=true' : ''}`);
      alert(res.data.message || 'User updated/deleted.');
      setUserToDelete(null);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete user.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const copyToClipboard = (text, e) => {
    e.stopPropagation();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedEmail(text);
      setTimeout(() => setCopiedEmail(null), 2000);
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    const headers = ['Name', 'Employee Code', 'Email', 'Phone', 'Role', 'Assigned Lead', 'Status'];
    const rows = filteredUsers.map((u) => [
      `"${u.name || ''}"`,
      `"${u.employeeCode || ''}"`,
      `"${u.email || ''}"`,
      `"${u.phone || ''}"`,
      `"${ROLE_LABEL[u.role] || u.role}"`,
      `"${u.lead ? u.lead.name : u.role === 'LEAD' ? `Lead (${u._count?.teamMembers || 0} members)` : 'Direct'}"`,
      `"${u.isActive ? 'Active' : 'Inactive'}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `raydoo_users_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered & Sorted Users
  const filteredUsers = useMemo(() => {
    return users
      .filter((u) => {
        // Tab Filter
        if (filter === 'ACTIVE' && !u.isActive) return false;
        if (filter === 'INACTIVE' && u.isActive) return false;
        if (filter === 'LEAD') {
          if (u.role !== 'LEAD' && u.role !== 'ZONE_MANAGER' && u.role !== 'ZONE_USER') return false;
        } else if (filter !== 'ALL' && filter !== 'ACTIVE' && filter !== 'INACTIVE' && u.role !== filter) {
          return false;
        }

        // Assigned Lead filter
        if (selectedLeadId) {
          if (selectedLeadId === 'NONE' && u.leadId) return false;
          if (selectedLeadId !== 'NONE' && String(u.leadId) !== String(selectedLeadId)) return false;
        }

        // Search Query
        if (searchQuery.trim().length > 0) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = u.name?.toLowerCase().includes(q);
          const matchEmail = u.email?.toLowerCase().includes(q);
          const matchCode = u.employeeCode?.toLowerCase().includes(q);
          const matchPhone = u.phone?.includes(q);
          const matchLead = u.lead?.name?.toLowerCase().includes(q);
          return matchName || matchEmail || matchCode || matchPhone || matchLead;
        }

        return true;
      })
      .sort((a, b) => {
        let valA = a[sortField];
        let valB = b[sortField];

        if (sortField === 'lead') {
          valA = a.lead?.name || '';
          valB = b.lead?.name || '';
        } else if (sortField === 'team') {
          valA = a._count?.teamMembers || 0;
          valB = b._count?.teamMembers || 0;
        }

        if (typeof valA === 'string') {
          valA = valA.toLowerCase();
          valB = (valB || '').toLowerCase();
        }

        if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
        if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
  }, [users, filter, selectedLeadId, searchQuery, sortField, sortDirection]);

  // Paginated Slices
  const totalPages = pageSize === 'ALL' ? 1 : Math.ceil(filteredUsers.length / pageSize) || 1;
  const paginatedUsers = useMemo(() => {
    if (pageSize === 'ALL') return filteredUsers;
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner spinner-lg"></div>
      </div>
    );
  }

  // Summary counts
  const totalCount = users.length;
  const activeCount = users.filter((u) => u.isActive).length;
  const leadsCount = users.filter((u) => u.role === 'LEAD').length;
  const spCount = users.filter((u) => u.role === 'SERVICE_PERSON').length;
  const adminCount = users.filter((u) => u.role === 'ADMIN').length;

  return (
    <div className="page-container animate-in">
      {/* Page Header */}
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>User Directory</h1>
          <p className={styles.pageSubtitle}>
            Manage team members, roles, reporting hierarchies, and system access
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            className="btn btn-primary"
            onClick={() => setShowCreateModal(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconPlus size={16} /> Add New User
          </button>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconTotal}`}>
            <IconUsers size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Total Directory</span>
            <span className={styles.kpiVal}>{totalCount}</span>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconActive}`}>
            <IconCheckCircle size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Active Accounts</span>
            <span className={styles.kpiVal} style={{ color: '#059669' }}>
              {activeCount}
            </span>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconLeads}`}>
            <IconBriefcase size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Team Leads</span>
            <span className={styles.kpiVal} style={{ color: '#8b5cf6' }}>
              {leadsCount}
            </span>
          </div>
        </div>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiIconBox} ${styles.kpiIconSP}`}>
            <IconShieldCheck size={20} />
          </div>
          <div className={styles.kpiInfo}>
            <span className={styles.kpiLabel}>Service Engineers</span>
            <span className={styles.kpiVal} style={{ color: '#d97706' }}>
              {spCount}
            </span>
          </div>
        </div>
      </div>

      {/* Controls Bar: Search, Lead Filter, Export & View Switcher */}
      <div className={styles.controlsBar}>
        <div className={styles.searchAndControlsRow}>
          <div className={styles.searchWrapper}>
            <span className={styles.searchIcon}>
              <IconSearch size={16} />
            </span>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search by name, email, code, phone..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
            {searchQuery && (
              <button
                className={styles.searchClear}
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
              >
                <IconX size={14} />
              </button>
            )}
          </div>

          <div className={styles.rightToolsGroup}>
            {/* Lead Filter dropdown */}
            <select
              className={styles.leadSelect}
              value={selectedLeadId}
              onChange={(e) => {
                setSelectedLeadId(e.target.value);
                setCurrentPage(1);
              }}
              title="Filter by assigned lead"
            >
              <option value="">All Team Leads</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  Lead: {l.name}
                </option>
              ))}
              <option value="NONE">No Assigned Lead</option>
            </select>

            {/* Export CSV */}
            <button
              type="button"
              className={styles.exportBtn}
              onClick={handleExportCSV}
              title="Export filtered directory to CSV"
            >
              <IconDownload size={15} />
              <span>Export CSV</span>
            </button>

            {/* View Mode Toggle */}
            <div className={styles.viewModeGroup}>
              <button
                type="button"
                className={`${styles.viewModeBtn} ${viewMode === 'table' ? styles.viewModeBtnActive : ''}`}
                onClick={() => setViewMode('table')}
                title="Switch to Data Table View"
              >
                Table
              </button>
              <button
                type="button"
                className={`${styles.viewModeBtn} ${viewMode === 'grid' ? styles.viewModeBtnActive : ''}`}
                onClick={() => setViewMode('grid')}
                title="Switch to Cards Grid View"
              >
                Cards
              </button>
            </div>
          </div>
        </div>

        {/* Filter Pills Bar */}
        <div className={styles.filterBar}>
          <div className={styles.filterPillsGroup}>
            {[
              { key: 'ALL', label: 'All Users', count: totalCount },
              { key: 'SERVICE_PERSON', label: 'Service Persons', count: spCount },
              { key: 'LEAD', label: 'Team Leads', count: leadsCount },
              { key: 'ADMIN', label: 'Admins', count: adminCount },
              { key: 'ACTIVE', label: 'Active', count: activeCount },
              { key: 'INACTIVE', label: 'Inactive', count: totalCount - activeCount },
            ].map((f) => (
              <button
                key={f.key}
                className={`${styles.filterBtn} ${filter === f.key ? styles.filterActive : ''}`}
                onClick={() => {
                  setFilter(f.key);
                  setCurrentPage(1);
                }}
              >
                <span>{f.label}</span>
                <span className={styles.filterCount}>{f.count}</span>
              </button>
            ))}
          </div>
          <span className={styles.resultCountText}>
            Showing <strong>{filteredUsers.length}</strong> user{filteredUsers.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* Main Content: Table or Grid */}
      {filteredUsers.length === 0 ? (
        <div className={`card ${styles.emptyState}`}>
          <div style={{ color: 'var(--text-muted)', opacity: 0.4, marginBottom: 12 }}>
            <IconUsers size={52} />
          </div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
            No users match your criteria
          </h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: 0 }}>
            Try adjusting your search query, lead filter, or role filter pills.
          </p>
        </div>
      ) : viewMode === 'table' ? (
        /* ================= EXECUTIVE DATA TABLE ================= */
        <div className={styles.tableCard}>
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.thSortable} onClick={() => handleSort('name')}>
                    <div className={styles.thContent}>
                      <span>User / Employee</span>
                      <span className={`${styles.sortArrow} ${sortField === 'name' ? styles.sortArrowActive : ''}`}>
                        {sortField === 'name' ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </div>
                  </th>
                  <th className={styles.thSortable} onClick={() => handleSort('role')}>
                    <div className={styles.thContent}>
                      <span>Role</span>
                      <span className={`${styles.sortArrow} ${sortField === 'role' ? styles.sortArrowActive : ''}`}>
                        {sortField === 'role' ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </div>
                  </th>
                  <th className={styles.thSortable} onClick={() => handleSort('lead')}>
                    <div className={styles.thContent}>
                      <span>Reporting / Team</span>
                      <span className={`${styles.sortArrow} ${sortField === 'lead' ? styles.sortArrowActive : ''}`}>
                        {sortField === 'lead' ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </div>
                  </th>
                  <th>Contact Info</th>
                  <th className={styles.thSortable} onClick={() => handleSort('isActive')}>
                    <div className={styles.thContent}>
                      <span>Status</span>
                      <span className={`${styles.sortArrow} ${sortField === 'isActive' ? styles.sortArrowActive : ''}`}>
                        {sortField === 'isActive' ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </div>
                  </th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedUsers.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  const avatarClass =
                    u.role === 'ADMIN'
                      ? styles.avatarAdmin
                      : u.role === 'LEAD'
                      ? styles.avatarLead
                      : styles.avatarSP;

                  return (
                    <tr
                      key={u.id}
                      className={`${styles.tableRow} ${!u.isActive ? styles.tableRowInactive : ''}`}
                      onClick={() => router.push(`/expenses/users/${u.id}`)}
                    >
                      {/* User identity & email */}
                      <td>
                        <div className={styles.userCell}>
                          <div className={`${styles.avatar} ${avatarClass}`}>
                            {u.name?.charAt(0).toUpperCase() || 'U'}
                          </div>
                          <div className={styles.userInfo}>
                            <div className={styles.userNameRow}>
                              <span className={styles.userName}>{u.name}</span>
                              {isSelf && <span className={styles.selfBadge}>You</span>}
                            </div>
                            <div className={styles.userEmail}>
                              <span>{u.email}</span>
                              <button
                                type="button"
                                className={styles.copyEmailBtn}
                                onClick={(e) => copyToClipboard(u.email, e)}
                                title={copiedEmail === u.email ? 'Copied!' : 'Copy email'}
                              >
                                {copiedEmail === u.email ? (
                                  <IconCheckCircle size={13} style={{ color: '#10b981' }} />
                                ) : (
                                  <IconCopy size={13} />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Role Pill */}
                      <td>
                        {u.role === 'ADMIN' && (
                          <span className={styles.roleBadgeAdmin}>
                            <IconShieldCheck size={13} /> Admin
                          </span>
                        )}
                        {u.role === 'LEAD' && (
                          <span className={styles.roleBadgeLead}>
                            <IconBriefcase size={13} /> Team Lead
                          </span>
                        )}
                        {u.role === 'SERVICE_PERSON' && (
                          <span className={styles.roleBadgeSP}>
                            <IconUsers size={13} /> Service Person
                          </span>
                        )}
                      </td>

                      {/* Reporting / Team */}
                      <td>
                        {u.role === 'SERVICE_PERSON' && (
                          u.lead ? (
                            <span className={styles.leadPill} title={`Reports to ${u.lead.name}`}>
                              <span className={styles.leadIcon}>↳</span> {u.lead.name}
                            </span>
                          ) : (
                            <span className={styles.systemBadge}>Direct (No Lead)</span>
                          )
                        )}
                        {u.role === 'LEAD' && (
                          <span className={styles.teamCountPill}>
                            <IconUsers size={12} />
                            {u._count?.teamMembers || 0} Member{u._count?.teamMembers !== 1 ? 's' : ''}
                          </span>
                        )}
                        {u.role === 'ADMIN' && (
                          <span className={styles.systemBadge}>Full Admin Access</span>
                        )}
                      </td>

                      {/* Contact Info */}
                      <td>
                        <div className={styles.contactCol} onClick={(e) => e.stopPropagation()}>
                          {u.phone ? (
                            <a href={`tel:${u.phone}`} className={styles.contactLink} title="Click to call">
                              <IconPhone size={13} />
                              <span>{u.phone}</span>
                            </a>
                          ) : (
                            <span className={styles.noPhone}>No phone</span>
                          )}
                        </div>
                      </td>

                      {/* Status Toggle */}
                      <td>
                        <div onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={`${styles.statusSwitch} ${
                              u.isActive ? styles.statusSwitchActive : styles.statusSwitchInactive
                            }`}
                            onClick={(e) => handleToggleStatus(u, e)}
                            disabled={isSelf}
                            title={
                              isSelf
                                ? 'Cannot modify own admin status'
                                : u.isActive
                                ? 'Click to deactivate account'
                                : 'Click to activate account'
                            }
                          >
                            <span className={styles.statusDot} />
                            <span>{u.isActive ? 'Active' : 'Inactive'}</span>
                          </button>
                        </div>
                      </td>

                      {/* Quick Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div className={styles.actionBtnsRow} onClick={(e) => e.stopPropagation()}>
                          <Link
                            href={`/expenses/users/${u.id}`}
                            className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                            title="View Profile Details"
                          >
                            <IconEye size={15} />
                          </Link>
                          <Link
                            href={`/expenses/users/${u.id}/edit`}
                            className={styles.actionBtn}
                            title="Edit User Profile"
                          >
                            <IconEdit size={15} />
                          </Link>
                          {!isSelf && (
                            <button
                              type="button"
                              className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                              onClick={() => setUserToDelete(u)}
                              title="Delete or Deactivate User"
                            >
                              <IconTrash size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Pagination & Density Controls */}
          <div className={styles.tableFooter}>
            <div>
              <span>
                Showing {paginatedUsers.length} of {filteredUsers.length} user{filteredUsers.length !== 1 ? 's' : ''}
              </span>
            </div>
            <div className={styles.paginationControls}>
              <select
                className="form-select"
                style={{ height: 32, padding: '2px 8px', fontSize: '0.8rem', width: 'auto' }}
                value={pageSize}
                onChange={(e) => {
                  setPageSize(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value));
                  setCurrentPage(1);
                }}
              >
                <option value={10}>10 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
                <option value="ALL">Show all</option>
              </select>

              {pageSize !== 'ALL' && totalPages > 1 && (
                <>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum = i + 1;
                    if (totalPages > 5 && currentPage > 3) {
                      pageNum = currentPage - 3 + i;
                      if (pageNum > totalPages) pageNum = totalPages - (4 - i);
                    }
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        className={`${styles.pageBtn} ${currentPage === pageNum ? styles.pageBtnActive : ''}`}
                        onClick={() => setCurrentPage(pageNum)}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ================= CARDS GRID VIEW ================= */
        <div className={styles.userGrid}>
          {filteredUsers.map((u) => {
            const isSelf = currentUser?.id === u.id;
            const avatarClass =
              u.role === 'ADMIN'
                ? styles.avatarAdmin
                : u.role === 'LEAD'
                ? styles.avatarLead
                : styles.avatarSP;

            return (
              <div
                key={u.id}
                className={styles.userCard}
                onClick={() => router.push(`/expenses/users/${u.id}`)}
              >
                <div className={styles.cardHeader}>
                  <div className={`${styles.avatar} ${avatarClass}`}>
                    {u.name?.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <div className={styles.headerInfo}>
                    <div className={styles.userNameRow}>
                      <span className={styles.userName}>{u.name}</span>
                      {isSelf && <span className={styles.selfBadge}>You</span>}
                    </div>
                    <span className={styles.userEmail}>{u.email}</span>
                  </div>

                  <div className={styles.cardActions} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      title="Edit User"
                      onClick={() => router.push(`/expenses/users/${u.id}/edit`)}
                    >
                      <IconEdit size={15} />
                    </button>
                    {!isSelf && (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                        title="Delete User"
                        onClick={() => setUserToDelete(u)}
                      >
                        <IconTrash size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.cardDetails}>
                  {u.phone && (
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>Phone</span>
                      <a
                        href={`tel:${u.phone}`}
                        className={styles.contactLink}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <IconPhone size={13} /> {u.phone}
                      </a>
                    </div>
                  )}
                  {u.lead && (
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>Lead</span>
                      <span className={styles.leadPill}>↳ {u.lead.name}</span>
                    </div>
                  )}
                  {u.role === 'LEAD' && (
                    <div className={styles.detailItem}>
                      <span className={styles.detailLabel}>Team Members</span>
                      <span className={styles.teamCountPill}>
                        {u._count?.teamMembers || 0} engineers
                      </span>
                    </div>
                  )}
                </div>

                <div className={styles.cardFooter}>
                  {u.role === 'ADMIN' && (
                    <span className={styles.roleBadgeAdmin}>Admin</span>
                  )}
                  {u.role === 'LEAD' && (
                    <span className={styles.roleBadgeLead}>Team Lead</span>
                  )}
                  {u.role === 'SERVICE_PERSON' && (
                    <span className={styles.roleBadgeSP}>Service Person</span>
                  )}

                  <div onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`${styles.statusSwitch} ${
                        u.isActive ? styles.statusSwitchActive : styles.statusSwitchInactive
                      }`}
                      onClick={(e) => handleToggleStatus(u, e)}
                      disabled={isSelf}
                      title={u.isActive ? 'Click to deactivate' : 'Click to activate'}
                    >
                      <span className={styles.statusDot} />
                      <span>{u.isActive ? 'Active' : 'Inactive'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create User Modal */}
      {showCreateModal && (
        <div className={styles.modalOverlay} onClick={() => setShowCreateModal(false)}>
          <div className={styles.modalBox} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 580 }}>
            <div className={styles.modalTop}>
              <h3>Create New User</h3>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setShowCreateModal(false)}
              >
                <IconX size={18} />
              </button>
            </div>

            {formError && (
              <div className="alert alert-error" style={{ marginBottom: 16 }}>
                <span>⚠️</span> {formError}
              </div>
            )}

            <form onSubmit={handleCreate}>
              <div className={styles.formGrid}>
                <div className="form-group">
                  <label className="form-label">Full Name *</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Ramesh Kumar"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Employee Code *</label>
                  <input
                    className="form-input"
                    placeholder="KDX-SP-005"
                    value={form.employeeCode}
                    onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email Address *</label>
                  <input
                    className="form-input"
                    type="email"
                    placeholder="name@kardex.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input
                    className="form-input"
                    placeholder="9876543210"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Role *</label>
                  <select
                    className="form-select"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                  >
                    <option value="SERVICE_PERSON">Service Person</option>
                    <option value="LEAD">Team Lead</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>
                {form.role === 'SERVICE_PERSON' && (
                  <div className="form-group">
                    <label className="form-label">Assign Lead</label>
                    <select
                      className="form-select"
                      value={form.leadId}
                      onChange={(e) => setForm({ ...form, leadId: e.target.value })}
                    >
                      <option value="">— No Lead (Direct) —</option>
                      {leads.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Operating Zone / Region</label>
                  <select
                    className="form-select"
                    value={form.zone}
                    onChange={(e) => setForm({ ...form, zone: e.target.value })}
                  >
                    <option value="">— Select Zone —</option>
                    <option value="South">South Zone</option>
                    <option value="North">North Zone</option>
                    <option value="West">West Zone</option>
                    <option value="East">East Zone</option>
                    <option value="Central">Central Zone</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Initial Password *</label>
                  <input
                    className="form-input"
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={formLoading}
                >
                  {formLoading ? (
                    <span className="flex items-center gap-2">
                      <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }}></span>
                      Creating...
                    </span>
                  ) : (
                    'Create Account'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Deactivate User Modal */}
      {userToDelete && (
        <div className={styles.modalOverlay} onClick={() => setUserToDelete(null)}>
          <div className={styles.modalBox} onClick={(e) => e.stopPropagation()}>
            <div className={styles.deleteModalHeader}>
              <div className={styles.deleteIconCircle}>
                <IconTrash size={22} />
              </div>
              <div>
                <h3>Delete User Account</h3>
                <p>Are you sure you want to remove {userToDelete.name}?</p>
              </div>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.warningNote}>
                <strong>Audit Compliance:</strong> If {userToDelete.name} has submitted or approved expense claims or advances, hard-deleting the record is blocked to maintain accounting audit integrity.
              </div>
              <p className="text-sm text-secondary mt-2" style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 10 }}>
                Choose <strong>Safely Deactivate</strong> to block sign-in while preserving accounting records, or <strong>Force Permanent Delete</strong> to purge all data.
              </p>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setUserToDelete(null)}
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
