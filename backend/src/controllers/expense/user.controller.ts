import { Response } from 'express';
import bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../../config/db';

/**
 * GET /api/expense-users or /api/users
 * List all users with zone, lead, and claims statistics
 */
export async function getUsers(req: any, res: Response) {
  try {
    const { role, search } = req.query as any;

    let where: any = {};
    if (role) {
      if (role === 'LEAD') {
        where.role = { in: ['ZONE_MANAGER', 'ZONE_USER'] };
      } else {
        where.role = role;
      }
    }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    const rawUsers = await (prisma as any).user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        employeeCode: true,
        zoneId: true,
        isActive: true,
        serviceZones: {
          include: {
            serviceZone: {
              select: { id: true, name: true, shortForm: true },
            },
          },
        },
        _count: {
          select: {
            expenseClaims: true,
            expenseApprovals: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    // Find all leads for zone assignment mapping
    const leadUsers = await (prisma as any).user.findMany({
      where: { role: { in: ['ZONE_MANAGER', 'ZONE_USER'] } },
      select: {
        id: true,
        name: true,
        email: true,
        employeeCode: true,
        serviceZones: {
          select: { serviceZoneId: true },
        },
      },
    });

    const users = rawUsers.map((u: any) => {
      const assignedZone = u.serviceZones?.[0]?.serviceZone?.name || (u.zoneId ? `Zone ${u.zoneId}` : null);
      const userZoneIds = (u.serviceZones || []).map((sz: any) => sz.serviceZone?.id || sz.serviceZoneId);

      // Find assigned lead if service person
      let assignedLead = null;
      if (u.role === 'SERVICE_PERSON' && userZoneIds.length > 0) {
        const leadMatch = leadUsers.find((l: any) =>
          l.id !== u.id &&
          l.serviceZones?.some((lsz: any) => userZoneIds.includes(lsz.serviceZoneId))
        );
        if (leadMatch) {
          assignedLead = {
            id: leadMatch.id,
            name: leadMatch.name,
            email: leadMatch.email,
            employeeCode: leadMatch.employeeCode,
          };
        }
      }

      // Count team members if lead or zone manager
      let teamMemberCount = 0;
      if (u.role === 'ZONE_MANAGER' || u.role === 'ZONE_USER') {
        teamMemberCount = rawUsers.filter((ru: any) =>
          ru.role === 'SERVICE_PERSON' &&
          ru.serviceZones?.some((rsz: any) => userZoneIds.includes(rsz.serviceZone?.id || rsz.serviceZoneId))
        ).length;
      }

      return {
        id: u.id,
        name: u.name || u.email.split('@')[0],
        email: u.email,
        phone: u.phone || '',
        role: u.role,
        employeeCode: u.employeeCode || `EMP-${u.id}`,
        zone: assignedZone || 'All Zones',
        zoneId: u.zoneId || (userZoneIds[0] ? String(userZoneIds[0]) : null),
        isActive: u.isActive !== false,
        leadId: assignedLead ? assignedLead.id : null,
        lead: assignedLead,
        _count: {
          teamMembers: teamMemberCount,
          claims: u._count?.expenseClaims || 0,
          approvals: u._count?.expenseApprovals || 0,
        },
      };
    });

    res.json(users);
  } catch (err: any) {
    console.error('getUsers error:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
}

/**
 * GET /api/expense-users/:id or /api/users/:id
 * Get single user profile with claims history & team hierarchy
 */
export async function getUserById(req: any, res: Response) {
  try {
    const { id } = req.params;
    const userId = parseInt(id);

    const u = await (prisma as any).user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        employeeCode: true,
        zoneId: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        serviceZones: {
          include: {
            serviceZone: true,
          },
        },
        expenseClaims: {
          select: {
            id: true,
            claimNumber: true,
            claimDate: true,
            totalAmount: true,
            status: true,
            purpose: true,
            customer: true,
            location: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        _count: {
          select: {
            expenseClaims: true,
            expenseApprovals: true,
          },
        },
      },
    });

    if (!u) {
      return res.status(404).json({ error: 'User not found' });
    }

    const assignedZone = u.serviceZones?.[0]?.serviceZone?.name || (u.zoneId ? `Zone ${u.zoneId}` : null);
    const userZoneIds = (u.serviceZones || []).map((sz: any) => sz.serviceZone?.id || sz.serviceZoneId);

    // Find team members if user is lead or admin
    let teamMembers: any[] = [];
    if (u.role === 'ZONE_MANAGER' || u.role === 'ZONE_USER' || u.role === 'ADMIN') {
      const team = await (prisma as any).user.findMany({
        where: {
          id: { not: userId },
          role: 'SERVICE_PERSON',
          ...(u.role !== 'ADMIN' && userZoneIds.length > 0
            ? {
                serviceZones: {
                  some: {
                    serviceZoneId: { in: userZoneIds },
                  },
                },
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          employeeCode: true,
          role: true,
          isActive: true,
        },
      });
      teamMembers = team;
    }

    // Find assigned lead if service person
    let assignedLead = null;
    if (u.role === 'SERVICE_PERSON' && userZoneIds.length > 0) {
      const lead = await (prisma as any).user.findFirst({
        where: {
          role: { in: ['ZONE_MANAGER', 'ZONE_USER'] },
          serviceZones: {
            some: {
              serviceZoneId: { in: userZoneIds },
            },
          },
        },
        select: {
          id: true,
          name: true,
          email: true,
          employeeCode: true,
        },
      });
      assignedLead = lead;
    }

    const responseData = {
      id: u.id,
      name: u.name || u.email.split('@')[0],
      email: u.email,
      phone: u.phone || '',
      role: u.role,
      employeeCode: u.employeeCode || `EMP-${u.id}`,
      zone: assignedZone || 'All Zones',
      zoneId: u.zoneId || (userZoneIds[0] ? String(userZoneIds[0]) : null),
      isActive: u.isActive !== false,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      leadId: assignedLead ? assignedLead.id : null,
      lead: assignedLead,
      teamMembers,
      claims: u.expenseClaims || [],
      _count: {
        teamMembers: teamMembers.length,
        claims: u._count?.expenseClaims || 0,
        approvals: u._count?.expenseApprovals || 0,
      },
    };

    res.json(responseData);
  } catch (err: any) {
    console.error('getUserById error:', err);
    res.status(500).json({ error: 'Failed to fetch user details' });
  }
}

/**
 * POST /api/expense-users or /api/users
 * Create a new user with credentials and zone assignment
 */
export async function createUser(req: any, res: Response) {
  try {
    const { name, email, phone, password, role, employeeCode, zone, zoneId } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const existing = await (prisma as any).user.findFirst({
      where: {
        OR: [
          { email: email.toLowerCase().trim() },
          ...(employeeCode ? [{ employeeCode: employeeCode.trim() }] : []),
        ],
      },
    });
    if (existing) {
      return res.status(400).json({ error: 'Email or Employee Code already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const tokenVersion = uuidv4();

    let targetRole = role || 'SERVICE_PERSON';
    if (targetRole === 'LEAD') targetRole = 'ZONE_MANAGER';

    // Resolve zoneId if name or ID provided
    let effectiveZoneId = zoneId ? String(zoneId) : null;
    let numericZoneId: number | null = null;
    if (!effectiveZoneId && zone) {
      const matchedZone = await (prisma as any).serviceZone.findFirst({
        where: { name: { contains: zone.trim(), mode: 'insensitive' } },
      });
      if (matchedZone) {
        effectiveZoneId = String(matchedZone.id);
        numericZoneId = matchedZone.id;
      }
    } else if (effectiveZoneId && !isNaN(parseInt(effectiveZoneId))) {
      numericZoneId = parseInt(effectiveZoneId);
    }

    const user = await (prisma as any).user.create({
      data: {
        email: email.toLowerCase().trim(),
        name: name ? name.trim() : email.split('@')[0],
        phone: phone ? phone.trim() : null,
        password: hashedPassword,
        role: targetRole,
        employeeCode: employeeCode ? employeeCode.trim() : null,
        zoneId: effectiveZoneId,
        tokenVersion,
        isActive: true,
        ...(numericZoneId
          ? {
              serviceZones: {
                create: {
                  serviceZoneId: numericZoneId,
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        employeeCode: true,
        zoneId: true,
        isActive: true,
      },
    });

    res.status(201).json(user);
  } catch (err: any) {
    console.error('createUser error:', err);
    res.status(500).json({ error: err.message || 'Failed to create user' });
  }
}

/**
 * PUT /api/expense-users/:id or /api/users/:id
 * Update user details, role, zone, password or status
 */
export async function updateUser(req: any, res: Response) {
  try {
    const { id } = req.params;
    const userId = parseInt(id);
    const { name, email, phone, role, employeeCode, zone, zoneId, isActive, password, newPassword } = req.body;

    const existing = await (prisma as any).user.findUnique({ where: { id: userId } });
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (email && email.toLowerCase().trim() !== existing.email.toLowerCase()) {
      const conflict = await (prisma as any).user.findUnique({
        where: { email: email.toLowerCase().trim() },
      });
      if (conflict) {
        return res.status(400).json({ error: 'Email already taken by another user' });
      }
    }

    if (employeeCode && employeeCode.trim() !== existing.employeeCode) {
      const conflict = await (prisma as any).user.findUnique({
        where: { employeeCode: employeeCode.trim() },
      });
      if (conflict) {
        return res.status(400).json({ error: 'Employee code already taken' });
      }
    }

    let hashedPassword = undefined;
    const pass = password || newPassword;
    if (pass && pass.trim().length > 0) {
      hashedPassword = await bcrypt.hash(pass.trim(), 10);
    }

    let targetRole = role;
    if (targetRole === 'LEAD') targetRole = 'ZONE_MANAGER';

    let effectiveZoneId = zoneId !== undefined ? (zoneId ? String(zoneId) : null) : existing.zoneId;
    let numericZoneId: number | null = null;
    if (zone && !zoneId) {
      const matchedZone = await (prisma as any).serviceZone.findFirst({
        where: { name: { contains: zone.trim(), mode: 'insensitive' } },
      });
      if (matchedZone) {
        effectiveZoneId = String(matchedZone.id);
        numericZoneId = matchedZone.id;
      }
    } else if (effectiveZoneId && !isNaN(parseInt(effectiveZoneId))) {
      numericZoneId = parseInt(effectiveZoneId);
    }

    const updated = await (prisma as any).user.update({
      where: { id: userId },
      data: {
        ...(name !== undefined && { name: name ? name.trim() : null }),
        ...(email && { email: email.toLowerCase().trim() }),
        ...(phone !== undefined && { phone: phone ? phone.trim() : null }),
        ...(employeeCode !== undefined && { employeeCode: employeeCode ? employeeCode.trim() : null }),
        ...(targetRole && { role: targetRole }),
        ...(effectiveZoneId !== undefined && { zoneId: effectiveZoneId }),
        ...(isActive !== undefined && { isActive }),
        ...(hashedPassword && { password: hashedPassword, tokenVersion: uuidv4() }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        employeeCode: true,
        zoneId: true,
        isActive: true,
      },
    });

    if (numericZoneId !== null) {
      await (prisma as any).servicePersonZone.deleteMany({ where: { userId } });
      await (prisma as any).servicePersonZone.create({
        data: {
          userId,
          serviceZoneId: numericZoneId,
        },
      });
    }

    res.json({
      success: true,
      user: updated,
      message: 'User updated successfully',
    });
  } catch (err: any) {
    console.error('updateUser error:', err);
    res.status(500).json({ error: err.message || 'Failed to update user' });
  }
}

/**
 * DELETE /api/expense-users/:id or /api/users/:id
 * Delete or safely deactivate user with audit protection
 */
export async function deleteUser(req: any, res: Response) {
  try {
    const { id } = req.params;
    const userId = parseInt(id);
    const force = req.query.force === 'true';

    if (req.user?.id === userId) {
      return res.status(400).json({ error: 'You cannot delete your own account while logged in' });
    }

    const user = await (prisma as any).user.findUnique({
      where: { id: userId },
      include: {
        _count: {
          select: {
            expenseClaims: true,
            expenseApprovals: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const hasFinancialRecords =
      (user._count?.expenseClaims || 0) > 0 || (user._count?.expenseApprovals || 0) > 0;

    if (hasFinancialRecords && !force) {
      await (prisma as any).user.update({
        where: { id: userId },
        data: { isActive: false },
      });
      return res.json({
        success: true,
        deactivated: true,
        message: `User ${user.name || user.email} has claims on record. Account was safely deactivated to preserve financial audit history.`,
      });
    }

    if (force && hasFinancialRecords) {
      await (prisma as any).expenseApproval.deleteMany({ where: { approverId: userId } });
      await (prisma as any).expenseClaim.deleteMany({ where: { submittedBy: userId } });
    }

    await (prisma as any).servicePersonZone.deleteMany({ where: { userId } });
    await (prisma as any).notification.deleteMany({ where: { userId } });
    await (prisma as any).user.delete({ where: { id: userId } });

    res.json({
      success: true,
      deleted: true,
      message: `User ${user.name || user.email} permanently deleted.`,
    });
  } catch (err: any) {
    console.error('deleteUser error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete user' });
  }
}

/**
 * GET /api/expense-users/notifications or /api/notifications
 */
export async function getNotifications(req: any, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const notifications = await (prisma as any).notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const unreadCount = await (prisma as any).notification.count({
      where: { userId: user.id, status: 'UNREAD' },
    });

    res.json({ notifications, unreadCount });
  } catch (err: any) {
    console.error('getNotifications error:', err);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
}

/**
 * PUT /api/expense-users/notifications/read-all
 */
export async function markAllRead(req: any, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    await (prisma as any).notification.updateMany({
      where: { userId: user.id, status: 'UNREAD' },
      data: { status: 'READ', readAt: new Date() },
    });

    res.json({ message: 'All notifications marked as read' });
  } catch (err: any) {
    console.error('markAllRead error:', err);
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
}
