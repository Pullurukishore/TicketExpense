import { Request, Response } from 'express';
import prisma from '../config/db';
import { AuthUser } from '../types/express'; // Import AuthUser type
import bcrypt from 'bcrypt'; // For password hashing

// Password hashing utility
const hashPassword = async (password: string): Promise<string> => {
  const saltRounds = 10;
  return await bcrypt.hash(password, saltRounds);
};

// Types
type ServicePersonRequest = Request & {
  user?: AuthUser;
  params: {
    id?: string;
  };
  body: {
    email: string;
    name?: string;
    phone?: string;
    password: string;
    serviceZoneIds?: number[];
  };
};

export const listServicePersons = async (req: Request & { user?: AuthUser }, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 30;
    const search = req.query.search as string || '';
    const offset = (page - 1) * limit;

    // Build where clause for search
    const where: any = { role: 'SERVICE_PERSON' };

    // For ZONE_USER and ZONE_MANAGER, only show service persons from their zones
    if (req.user?.role === 'ZONE_USER' || req.user?.role === 'ZONE_MANAGER') {
      // First, get the zones that this user belongs to
      const userZones = await prisma.servicePersonZone.findMany({
        where: { userId: req.user.id },
        select: { serviceZoneId: true }
      });

      const zoneIds = userZones.map(z => z.serviceZoneId);

      if (zoneIds.length > 0) {
        // Find service persons who belong to any of these zones
        where.serviceZones = {
          some: {
            serviceZoneId: { in: zoneIds }
          }
        };
      } else {
        // User has no zones, return empty result
        return res.json({
          success: true,
          data: [],
          pagination: { page, limit, total: 0, totalPages: 0 }
        });
      }
    }

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
        { id: { equals: parseInt(search) || 0 } }
      ];
    }

    const [servicePersons, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
          serviceZones: {
            include: {
              serviceZone: true
            }
          }
        },
        skip: offset,
        take: limit,
        orderBy: { id: 'desc' }
      }),
      prisma.user.count({ where })
    ]);

    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      data: servicePersons,
      pagination: {
        page,
        limit,
        total,
        totalPages
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch service persons' });
  }
};

export const getServicePerson = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const servicePerson = await prisma.user.findUnique({
      where: {
        id: Number(id),
        role: 'SERVICE_PERSON'
      },
      include: {
        serviceZones: {
          include: {
            serviceZone: true
          }
        }
      }
    });

    if (!servicePerson) {
      return res.status(404).json({ error: 'Service person not found' });
    }

    res.json(servicePerson);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch service person' });
  }
};

export const createServicePerson = async (req: ServicePersonRequest, res: Response) => {
  try {
    const { name, email, phone, password, serviceZoneIds = [], leadId } = req.body;
    // Validate input
    if (!email || !password || !phone) {
      return res.status(400).json({ error: 'Email, password, and phone number are required' });
    }

    // Check if email already exists
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already in use' });
    }

    let finalZoneIds: number[] = Array.isArray(serviceZoneIds) ? [...serviceZoneIds] : [];
    let resolvedZoneId: string | null = null;

    if (leadId) {
      const lead = await prisma.user.findUnique({
        where: { id: parseInt(leadId) },
        include: { serviceZones: true }
      });
      if (lead) {
        if (lead.zoneId) resolvedZoneId = lead.zoneId;
        const leadZoneIds = (lead.serviceZones || []).map((sz: any) => sz.serviceZoneId);
        for (const zid of leadZoneIds) {
          if (!finalZoneIds.includes(zid)) finalZoneIds.push(zid);
        }
        if (!resolvedZoneId && leadZoneIds[0]) resolvedZoneId = String(leadZoneIds[0]);
      }
    } else if (finalZoneIds[0]) {
      resolvedZoneId = String(finalZoneIds[0]);
    }

    // Validate service zones if provided
    if (finalZoneIds.length > 0) {
      const zones = await prisma.serviceZone.findMany({
        where: { id: { in: finalZoneIds } }
      });
      if (zones.length !== finalZoneIds.length) {
        return res.status(400).json({ error: 'One or more service zones are invalid' });
      }
    }

    // Create the service person
    const servicePerson = await prisma.user.create({
      data: {
        name: name || null,
        email,
        phone: phone || null, // Add phone field
        password: await hashPassword(password),
        role: 'SERVICE_PERSON',
        zoneId: resolvedZoneId,
        tokenVersion: '0', // Initialize token version
        serviceZones: finalZoneIds.length > 0 ? {
          create: finalZoneIds.map((zoneId: number) => ({
            serviceZoneId: zoneId
          }))
        } : undefined
      },
      include: {
        serviceZones: {
          include: {
            serviceZone: true
          }
        }
      }
    });

    // Don't return the password hash
    const { password: _, ...safeUser } = servicePerson;
    res.status(201).json(safeUser);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create service person' });
  }
};

export const updateServicePerson = async (req: ServicePersonRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { email, name, phone, password, serviceZoneIds, leadId } = req.body;

    // Check if service person exists
    const existingPerson = await prisma.user.findUnique({
      where: {
        id: Number(id),
        role: 'SERVICE_PERSON'
      }
    });

    if (!existingPerson) {
      return res.status(404).json({ error: 'Service person not found' });
    }

    // Validate phone for update
    if (phone !== undefined && !phone) {
      return res.status(400).json({ error: 'Phone number cannot be empty' });
    }

    let finalZoneIds = serviceZoneIds !== undefined ? [...serviceZoneIds] : undefined;
    let resolvedZoneId: string | undefined = undefined;

    if (leadId) {
      const lead = await prisma.user.findUnique({
        where: { id: parseInt(leadId) },
        include: { serviceZones: true }
      });
      if (lead) {
        if (lead.zoneId) resolvedZoneId = lead.zoneId;
        const leadZoneIds = (lead.serviceZones || []).map((sz: any) => sz.serviceZoneId);
        if (!finalZoneIds) finalZoneIds = [];
        for (const zid of leadZoneIds) {
          if (!finalZoneIds.includes(zid)) finalZoneIds.push(zid);
        }
        if (!resolvedZoneId && leadZoneIds[0]) resolvedZoneId = String(leadZoneIds[0]);
      }
    } else if (finalZoneIds && finalZoneIds[0]) {
      resolvedZoneId = String(finalZoneIds[0]);
    }

    // Validate service zones if provided
    if (finalZoneIds && finalZoneIds.length > 0) {
      const zones = await prisma.serviceZone.findMany({
        where: { id: { in: finalZoneIds } }
      });
      if (zones.length !== finalZoneIds.length) {
        return res.status(400).json({ error: 'One or more service zones are invalid' });
      }
    }

    // Update the service person
    const [updatedPerson] = await prisma.$transaction([
      prisma.user.update({
        where: { id: Number(id) },
        data: {
          ...(email && { email }),
          ...(name !== undefined && { name: name || null }),
          ...(phone !== undefined && { phone: phone || null }),
          ...(password && { password: await hashPassword(password) }),
          ...(resolvedZoneId !== undefined && { zoneId: resolvedZoneId }),
        }
      }),
      // Update service zone relationships
      ...(finalZoneIds !== undefined ? [
        prisma.servicePersonZone.deleteMany({
          where: { userId: Number(id) }
        }),
        ...(finalZoneIds.length > 0 ? [
          prisma.servicePersonZone.createMany({
            data: finalZoneIds.map((zoneId: number) => ({
              userId: Number(id),
              serviceZoneId: zoneId
            })),
            skipDuplicates: true
          })
        ] : [])
      ] : [])
    ]);

    // Fetch the updated person with relationships
    const servicePerson = await prisma.user.findUnique({
      where: { id: Number(id) },
      include: {
        serviceZones: {
          include: {
            serviceZone: true
          }
        }
      }
    });

    if (!servicePerson) {
      return res.status(404).json({ error: 'Service person not found after update' });
    }

    // Don't return the password hash
    const { password: _, ...safeUser } = servicePerson;
    res.json(safeUser);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update service person' });
  }
};

export const deleteServicePerson = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = Number(id);
    const force = req.query.force === 'true';

    // Check if service person exists
    const servicePerson = await prisma.user.findUnique({
      where: {
        id: userId,
        role: 'SERVICE_PERSON'
      },
      include: {
        _count: {
          select: {
            submittedClaims: true,
            expenseApprovals: true,
            assignedTickets: true,
            serviceZones: true,
            scheduledActivities: true,
            attendance: true,
          }
        }
      }
    });

    if (!servicePerson) {
      return res.status(404).json({ error: 'Service person not found' });
    }

    const ticketsCount = servicePerson._count?.assignedTickets || 0;
    const expenseClaimsCount = servicePerson._count?.submittedClaims || 0;
    const expenseApprovalsCount = servicePerson._count?.expenseApprovals || 0;
    const hasFinancialOrWorkHistory = expenseClaimsCount > 0 || expenseApprovalsCount > 0 || ticketsCount > 0;

    // Financial audit & work history safety:
    // If user has submitted expense claims, tickets, or audit trails, do NOT break foreign key constraints!
    // Safely deactivate the account and clean up active zone assignments so they no longer appear in active staff lists.
    if (hasFinancialOrWorkHistory && !force) {
      await prisma.$transaction([
        // Deactivate user so they cannot login or be assigned new work
        prisma.user.update({
          where: { id: userId },
          data: {
            isActive: false,
            zoneId: null
          }
        }),
        // Clean up zone assignments so they don't block zones
        prisma.servicePersonZone.deleteMany({
          where: { userId: userId }
        })
      ]);

      const historyDetails = [
        ticketsCount > 0 ? `${ticketsCount} tickets` : null,
        expenseClaimsCount > 0 ? `${expenseClaimsCount} expense claims` : null,
      ].filter(Boolean).join(' and ');

      return res.json({
        success: true,
        deactivated: true,
        message: `Service person ${servicePerson.name || servicePerson.email} has historical records (${historyDetails}). Account was safely deactivated and unassigned from active zones to preserve work & financial audit history.`,
        details: {
          tickets: ticketsCount,
          expenseClaims: expenseClaimsCount,
          serviceZonesCleaned: servicePerson._count?.serviceZones || 0
        }
      });
    }

    // If force=true or no historical records, clean up dependent relations and delete
    await prisma.$transaction(async (tx) => {
      // 1. Remove service zone assignments
      await tx.servicePersonZone.deleteMany({
        where: { userId: userId }
      });

      // 2. Unassign any assigned tickets to avoid FK errors
      await tx.ticket.updateMany({
        where: { assignedToId: userId },
        data: { assignedToId: null }
      });

      // 3. Delete attendance, activities if safe
      await tx.attendance.deleteMany({
        where: { userId: userId }
      });
      await tx.activitySchedule.deleteMany({
        where: { servicePersonId: userId }
      });

      // 4. Delete user record
      await tx.user.delete({
        where: { id: userId }
      });
    });

    res.json({
      success: true,
      message: 'Service person deleted successfully',
      cleanedRecords: {
        serviceZones: servicePerson._count?.serviceZones || 0
      }
    });
  } catch (error: any) {
    console.error('deleteServicePerson error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete service person' });
  }
};