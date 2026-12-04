import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import prisma from '../../config/db';
import { generateClaimNumber } from '../../utils/claimNumber';

export const STANDARD_SITE_PURPOSES = [
  'Breakdown Maintenance',
  'Preventive Maintenance (AMC)',
  'Installation & Commissioning',
  'Relocation / Re-installation',
  'Software / PLC Upgrade',
  'Customer Training',
  'Warranty Service',
  'Site Survey & Inspection',
  'Spare Parts Replacement',
];

async function resolveWorkContext(params: {
  ticketId?: any;
  ticketNo?: any;
  activityLogId?: any;
  activityScheduleId?: any;
  customerId?: any;
  assetId?: any;
  zone?: any;
  customer?: any;
  machineNo?: any;
  place?: any;
  location?: any;
  poSoNo?: any;
}) {
  let resolvedTicketId: number | null = params.ticketId ? parseInt(params.ticketId, 10) : null;
  let resolvedActivityLogId: number | null = params.activityLogId ? parseInt(params.activityLogId, 10) : null;
  let resolvedActivityScheduleId: number | null = params.activityScheduleId ? parseInt(params.activityScheduleId, 10) : null;
  let resolvedCustomerId: number | null = params.customerId ? parseInt(params.customerId, 10) : null;
  let resolvedAssetId: number | null = params.assetId ? parseInt(params.assetId, 10) : null;

  let resolvedTicketNo: string | null = params.ticketNo ? String(params.ticketNo).trim() : null;
  let resolvedCustomer: string = (params.customer || '').trim();
  let resolvedMachineNo: string | null = params.machineNo ? String(params.machineNo).trim() : null;
  let resolvedZone: string | undefined = params.zone;
  let resolvedPoSoNo: string | null = params.poSoNo ? String(params.poSoNo).trim() : null;
  let resolvedLocation: string = (params.place && String(params.place).trim()) || (params.location && String(params.location).trim()) || '';

  if (resolvedActivityLogId && !isNaN(resolvedActivityLogId)) {
    const act = await prisma.dailyActivityLog.findUnique({
      where: { id: resolvedActivityLogId },
      include: {
        activitySchedule: {
          include: {
            zone: true,
            customer: true,
          },
        },
      },
    });
    if (act) {
      if (!resolvedTicketId && act.ticketId) resolvedTicketId = act.ticketId;
      const metaScheduleId = (act.metadata as any)?.activityScheduleId;
      if (!resolvedActivityScheduleId) {
        resolvedActivityScheduleId = act.activityScheduleId || (metaScheduleId ? parseInt(metaScheduleId, 10) : null);
      }
      if (!resolvedLocation && act.location) resolvedLocation = act.location;
      if (!resolvedZone && act.activitySchedule?.zone?.name) resolvedZone = act.activitySchedule.zone.name;
      if (!resolvedCustomer && act.activitySchedule?.customer?.companyName) {
        resolvedCustomer = act.activitySchedule.customer.companyName;
      }
      if (!resolvedCustomerId && act.activitySchedule?.customerId) {
        resolvedCustomerId = act.activitySchedule.customerId;
      }
    }
  } else {
    resolvedActivityLogId = null;
  }

  if (resolvedActivityScheduleId && !isNaN(resolvedActivityScheduleId)) {
    const schedule = await prisma.activitySchedule.findUnique({
      where: { id: resolvedActivityScheduleId },
      include: {
        zone: true,
        customer: true,
      },
    });
    if (schedule) {
      if (!resolvedTicketId && schedule.ticketId) resolvedTicketId = schedule.ticketId;
      if (!resolvedCustomerId && schedule.customerId) resolvedCustomerId = schedule.customerId;
      if (!resolvedCustomer && schedule.customer?.companyName) resolvedCustomer = schedule.customer.companyName;
      if (!resolvedZone && schedule.zone?.name) resolvedZone = schedule.zone.name;
      if (!resolvedLocation && schedule.location) resolvedLocation = schedule.location;
    }
  } else {
    resolvedActivityScheduleId = null;
  }

  let matchedTicket: any = null;
  if (resolvedTicketId && !isNaN(resolvedTicketId)) {
    matchedTicket = await prisma.ticket.findUnique({
      where: { id: resolvedTicketId },
      include: { customer: true, asset: true, zone: true, poRequests: true },
    });
  } else if (resolvedTicketNo) {
    const parsedInt = parseInt(resolvedTicketNo, 10);
    matchedTicket = await prisma.ticket.findFirst({
      where: {
        OR: [
          { ticketNumber: resolvedTicketNo },
          ...(isNaN(parsedInt) ? [] : [{ id: parsedInt }]),
        ],
      },
      include: { customer: true, asset: true, zone: true, poRequests: true },
    });
    if (matchedTicket) resolvedTicketId = matchedTicket.id;
  }

  if (matchedTicket) {
    if (!resolvedTicketNo) {
      resolvedTicketNo = matchedTicket.ticketNumber ? String(matchedTicket.ticketNumber) : String(matchedTicket.id);
    }
    if (!resolvedCustomerId && matchedTicket.customerId) resolvedCustomerId = matchedTicket.customerId;
    if (!resolvedAssetId && matchedTicket.assetId) resolvedAssetId = matchedTicket.assetId;
    if (!resolvedCustomer && matchedTicket.customer?.companyName) resolvedCustomer = matchedTicket.customer.companyName;
    if (!resolvedMachineNo && matchedTicket.asset?.serialNo) resolvedMachineNo = matchedTicket.asset.serialNo;
    if (!resolvedZone && matchedTicket.zone?.name) resolvedZone = matchedTicket.zone.name;
    if (!resolvedLocation && (matchedTicket.customer?.address || matchedTicket.asset?.location)) {
      resolvedLocation = matchedTicket.customer?.address || matchedTicket.asset?.location || '';
    }
    if (!resolvedPoSoNo) {
      resolvedPoSoNo = matchedTicket.poNumber || matchedTicket.poRequests?.poNumber || null;
    }
  }

  return {
    ticketId: resolvedTicketId,
    activityLogId: resolvedActivityLogId,
    activityScheduleId: resolvedActivityScheduleId,
    customerId: resolvedCustomerId,
    assetId: resolvedAssetId,
    ticketNo: resolvedTicketNo,
    customer: resolvedCustomer || null,
    machineNo: resolvedMachineNo,
    zone: resolvedZone || null,
    poSoNo: resolvedPoSoNo,
    location: resolvedLocation,
  };
}

function mapExpenseItemInput(it: any) {
  return {
    category: it.category || 'OTHERS',
    amount: parseFloat(it.amount) || 0,
    expenseDate: it.expenseDate ? new Date(it.expenseDate) : new Date(),
    description: it.description || '',
    travelMode: it.travelMode || null,
    fromLocation: it.fromLocation || null,
    toLocation: it.toLocation || null,
    distanceKm: it.distanceKm !== undefined && it.distanceKm !== '' && it.distanceKm !== null
      ? parseFloat(it.distanceKm)
      : null,
    isRoundTrip: Boolean(it.isRoundTrip),
    merchant: it.merchant || null,
    receiptUrl: it.receiptUrl || null,
  };
}

async function syncWorkExpenseResolution(
  tx: any,
  target: { ticketId?: number | null; activityLogId?: number | null },
  status: 'UNRESOLVED' | 'NO_EXPENSE' | 'CLAIMED' | 'REMIND_LATER'
) {
  if (target.ticketId) {
    await tx.ticket.update({
      where: { id: target.ticketId },
      data: { expenseResolutionStatus: status },
    }).catch(() => null);
  }
  if (target.activityLogId) {
    await tx.dailyActivityLog.update({
      where: { id: target.activityLogId },
      data: { expenseResolutionStatus: status },
    }).catch(() => null);
  }
}

export async function getExpenses(req: any, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const {
      status,
      from,
      to,
      page = 1,
      limit = 20,
      scope,
      ticketId,
      activityLogId,
      activityScheduleId,
      unlinked,
    } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let where: any = {};
    const isExplicitAll = scope === 'all' || req.query.all === 'true';
    const hasWorkFilter = Boolean(ticketId || activityLogId || activityScheduleId);
    const isReviewerRole =
      user.role === 'ADMIN' ||
      user.role === 'ZONE_MANAGER' ||
      user.role === 'ZONE_USER' ||
      user.role === 'EXPERT_HELPDESK' ||
      user.role === 'LEAD';

    if (ticketId) where.ticketId = parseInt(ticketId);
    if (activityLogId) where.activityLogId = parseInt(activityLogId);
    if (activityScheduleId) where.activityScheduleId = parseInt(activityScheduleId);

    if (unlinked === 'true') {
      where.ticketId = null;
      where.activityLogId = null;
      where.activityScheduleId = null;
      where.submittedBy = user.id;
    } else if (status) {
      if (status === 'DRAFT') {
        if (isReviewerRole) {
          return res.json({ expenses: [], total: 0 });
        }
        where.submittedBy = user.id;
        where.status = 'DRAFT';
      } else {
        where.status = status;
        if (user.role === 'SERVICE_PERSON') {
          where.submittedBy = user.id;
        } else if (!isExplicitAll && !hasWorkFilter) {
          where.submittedBy = user.id;
        }
      }
    } else if (hasWorkFilter) {
      if (user.role === 'SERVICE_PERSON') {
        where.AND = [
          ...(where.AND || []),
          { OR: [{ submittedBy: user.id }, { status: { not: 'DRAFT' } }] },
        ];
      } else {
        where.status = { not: 'DRAFT' };
      }
    } else {
      if (!isExplicitAll || user.role === 'SERVICE_PERSON') {
        where.submittedBy = user.id;
      } else {
        where.status = { not: 'DRAFT' };
      }
    }

    if ((user.role === 'ZONE_MANAGER' || user.role === 'ZONE_USER' || user.role === 'LEAD') && isExplicitAll && !hasWorkFilter) {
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
        const teamUserIds = teamUsers.map((t: any) => t.userId);
        teamUserIds.push(user.id);

        where.OR = [
          { submittedBy: { in: teamUserIds } },
          { ticket: { zoneId: { in: assignedZoneIds } } },
        ];
      }
    }

    if (from || to) {
      where.claimDate = {};
      if (from) where.claimDate.gte = new Date(from);
      if (to) where.claimDate.lte = new Date(to);
    }

    const [expenses, total] = await Promise.all([
      (prisma as any).expenseClaim.findMany({
        where,
        include: {
          submitter: {
            select: { id: true, name: true, employeeCode: true, email: true },
          },
          ticket: {
            select: { id: true, ticketNumber: true, title: true, status: true, zoneId: true },
          },
          activityLog: {
            select: { id: true, title: true, activityType: true, startTime: true, endTime: true },
          },
          activitySchedule: {
            select: { id: true, activityType: true, description: true, scheduledDate: true },
          },
          items: true,
          approvals: {
            include: {
              approver: {
                select: { id: true, name: true },
              },
            },
          },
        },
        orderBy: { claimDate: 'desc' },
        skip,
        take: parseInt(limit),
      }),
      (prisma as any).expenseClaim.count({ where }),
    ]);

    res.json({
      expenses,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error: any) {
    console.error('getExpenses error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function getExpense(req: any, res: Response) {
  try {
    const { id } = req.params;
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const expense = await (prisma as any).expenseClaim.findUnique({
      where: { id: parseInt(id) },
      include: {
        submitter: {
          select: { id: true, name: true, employeeCode: true, email: true },
        },
        ticket: {
          select: { id: true, ticketNumber: true, title: true, status: true, zoneId: true },
        },
        activityLog: {
          select: { id: true, title: true, activityType: true, startTime: true, endTime: true },
        },
        activitySchedule: {
          select: { id: true, activityType: true, description: true, scheduledDate: true },
        },
        items: true,
        approvals: {
          include: {
            approver: {
              select: { id: true, name: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!expense) {
      return res.status(404).json({ error: 'Expense claim not found' });
    }

    if (expense.status === 'DRAFT' && expense.submittedBy !== user.id) {
      return res.status(403).json({ error: 'Access denied: drafts are private' });
    }

    res.json(expense);
  } catch (error: any) {
    console.error('getExpense error:', error);
    res.status(500).json({ error: error.message || 'Internal server error' });
  }
}

export async function createExpense(req: any, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const {
      claimDate,
      purpose,
      poSoNo,
      zone,
      location,
      place,
      customer,
      ticketNo,
      ticketId,
      activityLogId,
      activityScheduleId,
      customerId,
      assetId,
      machineNo,
      receipts,
      items = [],
      submitImmediately = false,
    } = req.body;

    if (submitImmediately && (!Array.isArray(items) || items.length === 0)) {
      return res.status(400).json({ error: 'Cannot submit a claim with no items' });
    }

    const effectiveReceipts = receipts ? (Array.isArray(receipts) ? receipts.join(',') : receipts.trim()) : null;
    const totalAmount = Array.isArray(items)
      ? items.reduce((sum: number, it: any) => sum + (parseFloat(it.amount) || 0), 0)
      : 0;

    const ctx = await resolveWorkContext({
      ticketId,
      ticketNo,
      activityLogId,
      activityScheduleId,
      customerId,
      assetId,
      zone,
      customer,
      machineNo,
      place,
      location,
      poSoNo,
    });

    const claim = await prisma.$transaction(async (tx: any) => {
      const claimNumber = await generateClaimNumber(tx);
      const isSubmit = Boolean(submitImmediately);

      const created = await tx.expenseClaim.create({
        data: {
          claimNumber,
          submittedBy: user.id,
          claimDate: claimDate ? new Date(claimDate) : new Date(),
          totalAmount,
          status: isSubmit ? 'PENDING' : 'DRAFT',
          submittedAt: isSubmit ? new Date() : null,
          purpose,
          poSoNo: ctx.poSoNo,
          zone: ctx.zone,
          location: ctx.location,
          customer: ctx.customer,
          ticketNo: ctx.ticketNo,
          ticketId: ctx.ticketId,
          activityLogId: ctx.activityLogId,
          activityScheduleId: ctx.activityScheduleId,
          customerId: ctx.customerId,
          assetId: ctx.assetId,
          machineNo: ctx.machineNo,
          receipts: effectiveReceipts,
          items: {
            create: items.map(mapExpenseItemInput),
          },
        },
        include: {
          items: true,
          ticket: {
            select: { id: true, ticketNumber: true, title: true, status: true },
          },
          activityLog: {
            select: { id: true, title: true, activityType: true, startTime: true },
          },
          activitySchedule: {
            select: { id: true, activityType: true, scheduledDate: true },
          },
        },
      });

      if (isSubmit) {
        await tx.expenseApproval.create({
          data: {
            claimId: created.id,
            approverId: user.id,
            action: 'PENDING',
          },
        });
      }

      if (isSubmit) {
        await syncWorkExpenseResolution(
          tx,
          { ticketId: ctx.ticketId, activityLogId: ctx.activityLogId },
          'CLAIMED'
        );
      }

      return created;
    });

    res.status(201).json(claim);
  } catch (error: any) {
    console.error('createExpense error:', error);
    res.status(500).json({ error: error.message || 'Failed to create expense claim' });
  }
}

export async function updateExpense(req: any, res: Response) {
  try {
    const { id } = req.params;
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const existing = await (prisma as any).expenseClaim.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing) return res.status(404).json({ error: 'Expense claim not found' });
    if (existing.submittedBy !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Unauthorized to edit this claim' });
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED' && user.role !== 'ADMIN') {
      return res.status(400).json({ error: 'Only DRAFT or REJECTED claims can be updated' });
    }

    const {
      purpose,
      poSoNo,
      zone,
      location,
      place,
      customer,
      ticketNo,
      ticketId,
      activityLogId,
      activityScheduleId,
      customerId,
      assetId,
      machineNo,
      receipts,
      items,
      claimDate,
    } = req.body;

    const effectiveLocation = (place && place.trim()) || (location && location.trim()) || existing.location;
    const effectiveReceipts = receipts ? (Array.isArray(receipts) ? receipts.join(',') : receipts.trim()) : existing.receipts;

    let totalAmount = existing.totalAmount;
    if (Array.isArray(items)) {
      totalAmount = items.reduce((sum: number, it: any) => sum + (parseFloat(it.amount) || 0), 0);
      await (prisma as any).expenseItem.deleteMany({ where: { claimId: parseInt(id) } });
    }

    const updated = await (prisma as any).expenseClaim.update({
      where: { id: parseInt(id) },
      data: {
        purpose: purpose !== undefined ? purpose : existing.purpose,
        poSoNo: poSoNo !== undefined ? poSoNo : existing.poSoNo,
        zone: zone !== undefined ? zone : existing.zone,
        location: effectiveLocation,
        customer: customer !== undefined ? customer : existing.customer,
        ticketNo: ticketNo !== undefined ? ticketNo : existing.ticketNo,
        ticketId: ticketId ? parseInt(ticketId) : existing.ticketId,
        activityLogId: activityLogId ? parseInt(activityLogId) : existing.activityLogId,
        activityScheduleId: activityScheduleId ? parseInt(activityScheduleId) : existing.activityScheduleId,
        customerId: customerId ? parseInt(customerId) : existing.customerId,
        assetId: assetId ? parseInt(assetId) : existing.assetId,
        machineNo: machineNo !== undefined ? machineNo : existing.machineNo,
        receipts: effectiveReceipts,
        claimDate: claimDate ? new Date(claimDate) : existing.claimDate,
        totalAmount,
        ...(Array.isArray(items)
          ? {
              items: {
                create: items.map(mapExpenseItemInput),
              },
            }
          : {}),
      },
      include: { items: true },
    });

    res.json(updated);
  } catch (error: any) {
    console.error('updateExpense error:', error);
    res.status(500).json({ error: error.message || 'Failed to update expense claim' });
  }
}

export async function linkExpenseToWork(req: any, res: Response) {
  try {
    const { id } = req.params;
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { ticketId, ticketNo, activityLogId, activityScheduleId, submitNow = false } = req.body;
    if (!ticketId && !ticketNo && !activityLogId && !activityScheduleId) {
      return res.status(400).json({ error: 'Provide ticketId, activityLogId, or activityScheduleId to link' });
    }

    const existing = await (prisma as any).expenseClaim.findUnique({
      where: { id: parseInt(id) },
      include: { items: true },
    });
    if (!existing) return res.status(404).json({ error: 'Expense claim not found' });

    const isPrivileged = user.role === 'ADMIN' || user.role === 'ZONE_MANAGER' || user.role === 'ZONE_USER';
    if (existing.submittedBy !== user.id && !isPrivileged) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const ctx = await resolveWorkContext({
      ticketId,
      ticketNo,
      activityLogId,
      activityScheduleId,
      customerId: existing.customerId,
      assetId: existing.assetId,
      zone: existing.zone,
      customer: existing.customer,
      machineNo: existing.machineNo,
      location: existing.location,
      poSoNo: existing.poSoNo,
    });

    const updated = await prisma.$transaction(async (tx: any) => {
      const shouldPromoteToPending = Boolean(submitNow) && (existing.status === 'DRAFT' || existing.status === 'REJECTED');
      if (shouldPromoteToPending && (!existing.items || existing.items.length === 0)) {
        throw new Error('Cannot submit a claim with no items');
      }

      const claim = await tx.expenseClaim.update({
        where: { id: existing.id },
        data: {
          ticketId: ctx.ticketId ?? existing.ticketId,
          activityLogId: ctx.activityLogId ?? existing.activityLogId,
          activityScheduleId: ctx.activityScheduleId ?? existing.activityScheduleId,
          ticketNo: existing.ticketNo || ctx.ticketNo,
          customerId: existing.customerId || ctx.customerId,
          customer: existing.customer || ctx.customer,
          assetId: existing.assetId || ctx.assetId,
          machineNo: existing.machineNo || ctx.machineNo,
          zone: existing.zone || ctx.zone,
          location: existing.location || ctx.location,
          poSoNo: existing.poSoNo || ctx.poSoNo,
          ...(shouldPromoteToPending ? { status: 'PENDING', submittedAt: new Date() } : {}),
        },
        include: {
          items: true,
          ticket: { select: { id: true, ticketNumber: true, title: true, status: true } },
          activityLog: { select: { id: true, title: true, activityType: true, startTime: true } },
          activitySchedule: { select: { id: true, activityType: true, scheduledDate: true } },
        },
      });

      if (shouldPromoteToPending) {
        await tx.expenseApproval.create({
          data: {
            claimId: claim.id,
            approverId: user.id,
            action: 'PENDING',
          },
        });
      }

      await syncWorkExpenseResolution(
        tx,
        { ticketId: claim.ticketId, activityLogId: claim.activityLogId },
        'CLAIMED'
      );

      return claim;
    });

    res.json({ message: 'Expense claim linked successfully', claim: updated });
  } catch (error: any) {
    console.error('linkExpenseToWork error:', error);
    res.status(error.message === 'Cannot submit a claim with no items' ? 400 : 500).json({
      error: error.message || 'Failed to link expense claim',
    });
  }
}

export async function deleteExpense(req: any, res: Response) {
  try {
    const { id } = req.params;
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const existing = await (prisma as any).expenseClaim.findUnique({
      where: { id: parseInt(id) },
    });

    if (!existing) return res.status(404).json({ error: 'Claim not found' });
    if (existing.submittedBy !== user.id && user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (existing.status !== 'DRAFT' && user.role !== 'ADMIN') {
      return res.status(400).json({ error: 'Only DRAFT claims can be deleted' });
    }

    await (prisma as any).expenseClaim.delete({ where: { id: parseInt(id) } });
    res.json({ message: 'Claim deleted successfully' });
  } catch (error: any) {
    console.error('deleteExpense error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete expense claim' });
  }
}

export async function submitExpense(req: any, res: Response) {
  try {
    const { id } = req.params;
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const existing = await (prisma as any).expenseClaim.findUnique({
      where: { id: parseInt(id) },
      include: { items: true },
    });

    if (!existing) return res.status(404).json({ error: 'Claim not found' });
    if (existing.submittedBy !== user.id) return res.status(403).json({ error: 'Forbidden' });
    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      return res.status(400).json({ error: 'Only draft or rejected claims can be submitted' });
    }

    if (!existing.items || existing.items.length === 0) {
      return res.status(400).json({ error: 'Cannot submit a claim with no items' });
    }
    if (!existing.totalAmount || existing.totalAmount <= 0) {
      return res.status(400).json({ error: 'Cannot submit a claim with ₹0 total amount' });
    }

    const updated = await prisma.$transaction(async (tx: any) => {
      const claim = await tx.expenseClaim.update({
        where: { id: parseInt(id) },
        data: {
          status: 'PENDING',
          submittedAt: new Date(),
        },
        include: { items: true },
      });

      await tx.expenseApproval.create({
        data: {
          claimId: claim.id,
          approverId: user.id,
          action: 'PENDING',
        },
      });

      await syncWorkExpenseResolution(
        tx,
        { ticketId: claim.ticketId, activityLogId: claim.activityLogId },
        'CLAIMED'
      );

      return claim;
    });

    res.json({ message: 'Expense claim submitted for approval', claim: updated });
  } catch (error: any) {
    console.error('submitExpense error:', error);
    res.status(500).json({ error: error.message || 'Failed to submit expense claim' });
  }
}
