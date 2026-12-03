import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import prisma from '../../config/db';

export async function getDashboardStats(req: any, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let claimWhere: any = {};
    let advanceWhere: any = {};

    if (user.role === 'SERVICE_PERSON') {
      claimWhere.submittedBy = user.id;
      advanceWhere.requestedBy = user.id;
    } else if (user.role === 'ZONE_MANAGER' || user.role === 'ZONE_USER' || user.role === 'LEAD') {
      const userZones = await (prisma as any).servicePersonZone.findMany({
        where: { userId: user.id },
        select: { serviceZoneId: true },
      });
      const assignedZoneIds = userZones.map((z: any) => z.serviceZoneId);
      if (user.zoneId && !isNaN(parseInt(user.zoneId))) {
        assignedZoneIds.push(parseInt(user.zoneId));
      }
      if (assignedZoneIds.length > 0) {
        const teamUsers = await (prisma as any).servicePersonZone.findMany({
          where: { serviceZoneId: { in: assignedZoneIds } },
          select: { userId: true },
        });
        const teamUserIds = Array.from(new Set([...teamUsers.map((t: any) => t.userId), user.id]));
        claimWhere = {
          OR: [
            { submittedBy: { in: teamUserIds } },
            { ticket: { zoneId: { in: assignedZoneIds } } },
          ],
        };
        advanceWhere = {
          OR: [
            { requestedBy: { in: teamUserIds } },
            { ticket: { zoneId: { in: assignedZoneIds } } },
          ],
        };
      }
    }

    const [
      totalClaims,
      pendingClaims,
      approvedClaims,
      rejectedClaims,
      paidClaims,
      totalAdvances,
      pendingAdvances,
      approvedAdvances,
      settledAdvances,
      rejectedAdvances,
      recentExpenses,
      recentAdvances,
      claimItems,
    ] = await Promise.all([
      (prisma as any).expenseClaim.count({ where: claimWhere }),
      (prisma as any).expenseClaim.count({ where: { ...claimWhere, status: 'PENDING' } }),
      (prisma as any).expenseClaim.count({ where: { ...claimWhere, status: 'APPROVED' } }),
      (prisma as any).expenseClaim.count({ where: { ...claimWhere, status: 'REJECTED' } }),
      (prisma as any).expenseClaim.count({ where: { ...claimWhere, status: 'PAID' } }),
      (prisma as any).advance.count({ where: advanceWhere }),
      (prisma as any).advance.count({ where: { ...advanceWhere, status: 'PENDING' } }),
      (prisma as any).advance.count({ where: { ...advanceWhere, status: 'APPROVED' } }),
      (prisma as any).advance.count({ where: { ...advanceWhere, status: 'SETTLED' } }),
      (prisma as any).advance.count({ where: { ...advanceWhere, status: 'REJECTED' } }),
      (prisma as any).expenseClaim.findMany({
        where: claimWhere,
        include: {
          submitter: { select: { id: true, name: true, email: true } },
          ticket: { select: { id: true, ticketNumber: true, title: true } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      (prisma as any).advance.findMany({
        where: advanceWhere,
        include: {
          requester: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      (prisma as any).expenseItem.findMany({
        where: { claim: claimWhere },
        select: { category: true, amount: true },
      }),
    ]);

    const [
      approvedClaimSums,
      totalClaimSums,
      approvedAdvanceSums,
      settledAdvanceSums,
      pendingAdvanceSums,
    ] = await Promise.all([
      (prisma as any).expenseClaim.aggregate({
        where: { ...claimWhere, status: { in: ['APPROVED', 'PAID'] } },
        _sum: { totalAmount: true },
      }),
      (prisma as any).expenseClaim.aggregate({
        where: { ...claimWhere, status: { not: 'REJECTED' } },
        _sum: { totalAmount: true },
      }),
      (prisma as any).advance.aggregate({
        where: { ...advanceWhere, status: 'APPROVED' },
        _sum: { amount: true },
      }),
      (prisma as any).advance.aggregate({
        where: { ...advanceWhere, status: 'SETTLED' },
        _sum: { amount: true },
      }),
      (prisma as any).advance.aggregate({
        where: { ...advanceWhere, status: 'PENDING' },
        _sum: { amount: true },
      }),
    ]);

    const byCategory = { DA: 0, TRAVELLING: 0, ROOMS: 0, OTHERS: 0 };
    for (const item of claimItems) {
      const cat = String(item.category || 'OTHERS').toUpperCase();
      const amt = Number(item.amount || 0);
      if (cat === 'DA') byCategory.DA += amt;
      else if (cat === 'TRAVELLING' || cat === 'TRAVEL') byCategory.TRAVELLING += amt;
      else if (cat === 'ROOMS') byCategory.ROOMS += amt;
      else byCategory.OTHERS += amt;
    }

    const totalSpent = Number(totalClaimSums._sum.totalAmount || 0);
    const approvedAmount = Number(approvedClaimSums._sum.totalAmount || 0);
    const activeAdvanceBalance = Number(approvedAdvanceSums._sum.amount || 0);
    const settledAdvanceAmount = Number(settledAdvanceSums._sum.amount || 0);
    const pendingAdvanceAmount = Number(pendingAdvanceSums._sum.amount || 0);
    const totalAdvanceReceived = activeAdvanceBalance + settledAdvanceAmount;

    res.json({
      totalClaims,
      pendingClaims,
      approvedClaims,
      rejectedClaims,
      paidClaims,
      totalSpent,
      approvedAmount,
      totalAdvances,
      pendingAdvances,
      approvedAdvances,
      settledAdvances,
      rejectedAdvances,
      totalAdvanceReceived,
      activeAdvanceBalance,
      settledAdvanceAmount,
      pendingAdvanceAmount,
      netBalance: totalSpent - totalAdvanceReceived,
      byCategory,
      recentExpenses,
      recentAdvances,
    });
  } catch (error: any) {
    console.error('getDashboardStats error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function getPoSoCostingReport(req: any, res: Response) {
  try {
    const { poSoNo, customer, status } = req.query as any;

    let where: any = {};
    if (poSoNo) where.poSoNo = { contains: poSoNo, mode: 'insensitive' };
    if (customer) where.customer = { contains: customer, mode: 'insensitive' };
    if (status) where.status = status;

    const claims = await (prisma as any).expenseClaim.findMany({
      where,
      include: {
        items: true,
        submitter: { select: { id: true, name: true, employeeCode: true } },
        ticket: { select: { id: true, ticketNumber: true, title: true } },
      },
      orderBy: { claimDate: 'desc' },
    });

    // Group by poSoNo
    const grouped: { [key: string]: any } = {};
    for (const c of claims) {
      const key = c.poSoNo || 'NO_PO_SO';
      if (!grouped[key]) {
        grouped[key] = {
          poSoNo: key,
          customer: c.customer,
          totalAmount: 0,
          claimsCount: 0,
          claims: [],
        };
      }
      grouped[key].totalAmount += c.totalAmount;
      grouped[key].claimsCount += 1;
      grouped[key].claims.push(c);
    }

    res.json(Object.values(grouped));
  } catch (error: any) {
    console.error('getPoSoCostingReport error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}
