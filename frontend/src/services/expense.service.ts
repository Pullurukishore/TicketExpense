import api from '@/lib/api/axios';

export const expenseService = {
  async getExpenses(params: any = {}) {
    const res = await api.get('/expenses', { params });
    return res.data;
  },

  async getExpense(id: number | string) {
    const res = await api.get(`/expenses/${id}`);
    return res.data;
  },

  async createExpense(data: any) {
    const res = await api.post('/expenses', data);
    return res.data;
  },

  async updateExpense(id: number | string, data: any) {
    const res = await api.put(`/expenses/${id}`, data);
    return res.data;
  },

  async deleteExpense(id: number | string) {
    const res = await api.delete(`/expenses/${id}`);
    return res.data;
  },

  async submitExpense(id: number | string) {
    const res = await api.post(`/expenses/${id}/submit`);
    return res.data;
  },

  // Advances
  async getAdvances(params: any = {}) {
    const res = await api.get('/advances', { params });
    return res.data;
  },

  async createAdvance(data: any) {
    const res = await api.post('/advances', data);
    return res.data;
  },

  async submitAdvance(id: number | string) {
    const res = await api.post(`/advances/${id}/submit`);
    return res.data;
  },

  // Approvals
  async getPendingApprovals() {
    const res = await api.get('/expense-approvals');
    return res.data;
  },

  async approveExpense(id: number | string, comments: string = '') {
    const res = await api.post(`/expense-approvals/expenses/${id}/approve`, { comments });
    return res.data;
  },

  async rejectExpense(id: number | string, comments: string = '') {
    const res = await api.post(`/expense-approvals/expenses/${id}/reject`, { comments });
    return res.data;
  },

  async approveAdvance(id: number | string, comments: string = '') {
    const res = await api.post(`/expense-approvals/advances/${id}/approve`, { comments });
    return res.data;
  },

  async rejectAdvance(id: number | string, comments: string = '') {
    const res = await api.post(`/expense-approvals/advances/${id}/reject`, { comments });
    return res.data;
  },

  // Reports & Stats
  async getDashboardStats() {
    const res = await api.get('/expense-reports/dashboard');
    return res.data;
  },

  async getPoSoReport(params: any = {}) {
    const res = await api.get('/expense-reports/poso', { params });
    return res.data;
  },

  async uploadReceipt(file: File) {
    const formData = new FormData();
    formData.append('receipt', file);
    const res = await api.post('/expenses/upload/receipt', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return res.data;
  },

  async uploadReceipts(files: File[]) {
    const formData = new FormData();
    files.forEach((f) => formData.append('receipts', f, f.name || 'receipt.jpg'));
    const res = await api.post('/expenses/upload/receipts', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return res.data;
  },

  async linkExpense(
    id: number | string,
    payload: {
      ticketId?: number | null;
      ticketNo?: string | null;
      activityLogId?: number | null;
      activityScheduleId?: number | null;
      submitNow?: boolean;
    }
  ) {
    const res = await api.patch(`/expenses/${id}/link`, payload);
    return res.data;
  },

  async setTicketExpenseResolution(
    ticketId: number | string,
    status: 'UNRESOLVED' | 'NO_EXPENSE' | 'CLAIMED' | 'REMIND_LATER'
  ) {
    const res = await api.post(`/tickets/${ticketId}/expense-resolution`, { status });
    return res.data;
  },

  async setActivityExpenseResolution(
    activityId: number | string,
    status: 'UNRESOLVED' | 'NO_EXPENSE' | 'CLAIMED' | 'REMIND_LATER'
  ) {
    const res = await api.post(`/activities/${activityId}/expense-resolution`, { status });
    return res.data;
  },
};
