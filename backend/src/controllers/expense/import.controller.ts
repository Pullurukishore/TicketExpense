// @ts-nocheck
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
import prisma from '../../config/db';
import { generateClaimNumbersBatch } from '../../utils/claimNumber';

const VALID_CATEGORIES = ['TRAVELLING', 'DA', 'ROOMS', 'OTHERS'];

/**
 * Normalize OpenXML buffers exported by tools like Rydoo / Xpenditure (which use <x:...> tags & UTF-8 BOM)
 * so ExcelJS can parse them cleanly alongside standard Excel files.
 */
async function normalizeXlsxBuffer(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  let modified = false;

  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir && name.endsWith('.xml')) {
      const xml = await entry.async('string');
      if (xml.charCodeAt(0) === 0xfeff || xml.includes('<x:') || xml.includes('xmlns:x=')) {
        const cleaned = xml
          .replace(/^\uFEFF/, '')
          .replace(/<(\/?)x:/g, '<$1')
          .replace(/xmlns:x=/g, 'xmlns=');
        zip.file(name, cleaned);
        modified = true;
      }
    }
  }

  return modified ? zip.generateAsync({ type: 'nodebuffer' }) : buffer;
}

/**
 * Unwrap ExcelJS cell value into a clean primitive or Date.
 */
function unwrapCellValue(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    if (val.result !== undefined) return unwrapCellValue(val.result);
    if (val.text !== undefined) return String(val.text);
    if (Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text || '').join('');
    }
    if (val.hyperlink !== undefined) return String(val.text || val.hyperlink);
  }
  return val;
}

/**
 * Normalize a column header for resilient matching (handles trailing spaces & casing).
 */
function normalizeHeader(header) {
  if (header === null || header === undefined) return '';
  return String(header).replace(/\s+/g, ' ').trim().toLowerCase();
}

function getField(rowObj, ...candidates) {
  for (const key of candidates) {
    const val = rowObj[key];
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return val;
    }
  }
  return null;
}

function parseExcelDate(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val;
  }
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date (epoch 1899-12-30)
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  const str = String(val).trim();
  if (!str) return null;

  // Handle DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    const d = new Date(Date.UTC(year, month, day));
    return isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function parseAmount(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  const cleaned = String(val).replace(/[^0-9.\-]/g, '');
  const num = parseFloat(cleaned);
  return isFinite(num) ? num : 0;
}

function toIsoDateOnly(dateObj) {
  if (!dateObj || isNaN(dateObj.getTime())) return null;
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Map Xpenditure / Rydoo Type, Category, and metadata into Raydoo's 4 categories.
 */
function mapExternalCategory(rowObj) {
  const type = String(getField(rowObj, 'type') || '').toLowerCase();
  const category = String(getField(rowObj, 'category', 'category hierarchy') || '').toLowerCase();
  const mileageName = String(getField(rowObj, 'mileageratename') || '').toLowerCase();
  const perDiemName = String(getField(rowObj, 'per diem rate name') || '').toLowerCase();
  const checkIn = getField(rowObj, 'checkindate', 'checkoutdate', 'numberofnights');
  const distance = parseAmount(getField(rowObj, 'distance'));

  const combined = `${type} ${category} ${mileageName}`;

  if (
    distance > 0 ||
    mileageName ||
    /(mileage|travel|flight|air|train|rail|taxi|cab|uber|ola|rapido|bus|metro|fuel|petrol|diesel|toll|parking|car|transport|conveyance|commute)/.test(combined)
  ) {
    return 'TRAVELLING';
  }

  if (
    checkIn !== null ||
    /(hotel|room|lodging|accommodation|stay|guest house|hostel|boarding)/.test(combined)
  ) {
    return 'ROOMS';
  }

  if (
    perDiemName ||
    /(per diem|daily allowance|meal|food|lunch|dinner|breakfast|refreshment|allowance|subsistence|\bda\b)/.test(`${combined} ${perDiemName}`)
  ) {
    return 'DA';
  }

  return 'OTHERS';
}

/**
 * Build a Raydoo-compatible pipe-delimited description so UI & PDF parsers work seamlessly.
 */
function buildImportedDescription({
  merchant,
  category,
  from,
  to,
  distance,
  rate,
  unit,
  mileageRateName,
  numberOfNights,
  comment,
  orderPosition,
  xpdReference,
}) {
  const parts = [];
  const cleanMerchant = merchant ? String(merchant).trim() : (mileageRateName ? String(mileageRateName).trim() : 'External Import');
  parts.push(`Merchant: ${cleanMerchant}`);

  if (category === 'TRAVELLING' && (from || to || distance > 0)) {
    const modeLabel = mileageRateName ? String(mileageRateName).trim() : 'Mileage';
    parts.push(`[Travel: ${modeLabel}]`);
    if (from && to) {
      const distText = distance > 0
        ? ` (${distance} ${unit || 'km'}${rate > 0 ? ` @ ₹${rate}/${unit || 'km'}` : ''})`
        : '';
      parts.push(`Route: ${String(from).trim()} → ${String(to).trim()}${distText}`);
    } else if (distance > 0) {
      parts.push(`Distance: ${distance} ${unit || 'km'}${rate > 0 ? ` @ ₹${rate}/${unit || 'km'}` : ''}`);
    }
  } else if (category === 'ROOMS' && numberOfNights) {
    parts.push(`[Stay: ${numberOfNights} night(s)]`);
  }

  if (comment && String(comment).trim()) {
    parts.push(String(comment).trim());
  }
  if (orderPosition && String(orderPosition).trim()) {
    parts.push(`Order Pos: ${String(orderPosition).trim()}`);
  }
  if (xpdReference && String(xpdReference).trim()) {
    parts.push(`Ref: ${String(xpdReference).trim()}`);
  }

  return parts.join(' | ');
}

function buildCompositeExternalRef(dateStr, amount, poSoNo, employee, category, comment) {
  const raw = [dateStr || '', amount.toFixed(2), poSoNo || '', employee || '', category || '', comment || ''].join('|');
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
  return `XLS-${hash}`;
}

/**
 * Match row employee metadata against Raydoo users, falling back to uploader (or explicit targetUser).
 */
function resolveMatchedUser(rowObj, users, uploader, targetUser = null) {
  if (targetUser) {
    return {
      id: targetUser.id,
      name: targetUser.name,
      employeeCode: targetUser.employeeCode,
      role: targetUser.role,
      zone: targetUser.zone,
      leadId: targetUser.leadId,
      matchedBy: 'MANUAL_SELECTION',
    };
  }

  const email = String(getField(rowObj, 'useremail') || '').trim().toLowerCase();
  const workdayId = String(getField(rowObj, 'workday id', 'user id') || '').trim().toLowerCase();
  const empName = String(getField(rowObj, 'employee') || '').trim().toLowerCase();

  if (email) {
    const byEmail = users.find((u) => (u.email || '').toLowerCase() === email);
    if (byEmail) return { ...byEmail, matchedBy: 'EMAIL' };
  }
  if (workdayId) {
    const byCode = users.find((u) => (u.employeeCode || '').toLowerCase() === workdayId);
    if (byCode) return { ...byCode, matchedBy: 'EMPLOYEE_CODE' };
  }
  if (empName) {
    const byName = users.find((u) => (u.name || '').toLowerCase() === empName);
    if (byName) return { ...byName, matchedBy: 'NAME' };
  }

  return {
    id: uploader.id,
    name: uploader.name,
    employeeCode: uploader.employeeCode,
    role: uploader.role,
    zone: uploader.zone,
    leadId: uploader.leadId,
    matchedBy: 'UPLOADER_FALLBACK',
  };
}

/**
 * Check if current user is allowed to assign imported expenses to targetUserId.
 */
function canAssignToUser(currentUser, targetUser) {
  if (!targetUser) return false;
  if (currentUser.role === 'ADMIN') return true;
  if (currentUser.role === 'LEAD') {
    return targetUser.id === currentUser.id || targetUser.leadId === currentUser.id;
  }
  return targetUser.id === currentUser.id;
}

/**
 * Parse an uploaded Excel buffer into normalized preview rows.
 */
async function parseExcelBuffer(buffer, currentUser, targetUserId = null) {
  const normalizedBuffer = await normalizeXlsxBuffer(buffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(normalizedBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('The uploaded Excel file contains no worksheets.');
  }

  const headerRow = worksheet.getRow(1);
  const headers = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = normalizeHeader(unwrapCellValue(cell.value));
  });

  if (headers.filter(Boolean).length === 0) {
    throw new Error('Header row is empty. Please upload a valid expense export Excel file.');
  }

  const [users, uploader] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, email: true, employeeCode: true, role: true, zone: true, leadId: true },
    }),
    prisma.user.findUnique({
      where: { id: currentUser.id },
      select: { id: true, name: true, email: true, employeeCode: true, role: true, zone: true, leadId: true },
    }),
  ]);

  let explicitTargetUser = null;
  if (targetUserId) {
    const parsedTargetId = parseInt(targetUserId, 10);
    const found = users.find((u) => u.id === parsedTargetId);
    if (!found || !canAssignToUser(currentUser, found)) {
      throw new Error('Selected team member / lead is not valid or not in your team.');
    }
    explicitTargetUser = found;
  }

  const parsedRows = [];

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header row

    const rowObj = {};
    let hasAnyValue = false;

    for (let col = 1; col < headers.length; col++) {
      const h = headers[col];
      if (!h) continue;
      const val = unwrapCellValue(row.getCell(col).value);
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasAnyValue = true;
      }
      // Keep first non-empty value for duplicate header names (e.g. multiple Currency columns)
      if (rowObj[h] === undefined || rowObj[h] === null || String(rowObj[h]).trim() === '') {
        rowObj[h] = val;
      }
    }

    if (!hasAnyValue) return;

    const rawDate = getField(rowObj, 'transaction date', 'date submitted', 'upload date');
    const parsedDate = parseExcelDate(rawDate) || new Date();
    const dateStr = toIsoDateOnly(parsedDate);

    const amount = parseAmount(
      getField(rowObj, 'amount', 'branch amount', 'total amount', 'total amount reimbursable')
    );
    const currency = String(getField(rowObj, 'currency', 'branch currency') || 'INR').trim();

    const poSoNo = String(
      getField(rowObj, 'order number', 'order number value', 'project id', 'project') || ''
    ).trim();
    const orderPosition = String(
      getField(rowObj, 'order position', 'order position value') || ''
    ).trim();

    const extCategory = String(getField(rowObj, 'category') || '').trim();
    const extCategoryCode = String(getField(rowObj, 'category number') || '').trim();
    const extType = String(getField(rowObj, 'type') || '').trim();
    const mappedCategory = mapExternalCategory(rowObj);

    const merchant = String(getField(rowObj, 'merchant') || '').trim();
    const mileageRateName = String(getField(rowObj, 'mileageratename') || '').trim();
    const from = String(getField(rowObj, 'from') || '').trim();
    const to = String(getField(rowObj, 'to') || '').trim();
    const distance = parseAmount(getField(rowObj, 'distance'));
    const rate = parseAmount(getField(rowObj, 'rate'));
    const unit = String(getField(rowObj, 'unit') || 'km').trim();
    const numberOfNights = getField(rowObj, 'numberofnights');
    const comment = String(getField(rowObj, 'comment', 'tripcomment', 'trip') || '').trim();
    const excelLocation = String(getField(rowObj, 'location') || '').trim();
    const branch = String(getField(rowObj, 'branch') || '').trim();

    const employeeLabel = String(getField(rowObj, 'employee') || '').trim();
    const employeeEmail = String(getField(rowObj, 'useremail') || '').trim();
    const workdayId = String(getField(rowObj, 'workday id', 'user id') || '').trim();

    const xpdRef = String(getField(rowObj, 'xpdreference') || '').trim();
    const guidRef = String(getField(rowObj, 'referencenumber') || '').trim();
    const externalRef = xpdRef || guidRef || buildCompositeExternalRef(
      dateStr,
      amount,
      poSoNo,
      employeeEmail || workdayId || employeeLabel,
      extCategory || extType,
      comment
    );

    const rawImageLink = String(getField(rowObj, 'imagelink') || '').trim();
    const receiptUrl = /^https?:\/\//i.test(rawImageLink) ? rawImageLink : null;

    const dateApproved = getField(rowObj, 'date approved', 'date reimbursed');
    const approvedBy = String(getField(rowObj, 'approved by') || '').trim();

    const matchedUser = resolveMatchedUser(rowObj, users, uploader, explicitTargetUser);

    const location = excelLocation || to || from || branch || 'Site Visit';
    const purpose = comment || extType || extCategory || 'Team Lead Site Visit (Imported)';
    const effectiveMerchant = merchant || mileageRateName || extType || 'External Import';

    const description = buildImportedDescription({
      merchant: effectiveMerchant,
      category: mappedCategory,
      from,
      to,
      distance,
      rate,
      unit,
      mileageRateName,
      numberOfNights,
      comment,
      orderPosition,
      xpdReference: xpdRef || guidRef,
    });

    const warnings = [];
    if (!poSoNo) warnings.push('Missing PO / SO (Order number)');
    if (amount <= 0) warnings.push('Amount must be greater than 0');
    if (matchedUser.matchedBy === 'UPLOADER_FALLBACK' && (employeeLabel || employeeEmail)) {
      warnings.push(`"${employeeLabel || employeeEmail}" not in Raydoo — assigned to ${uploader.name}`);
    }

    parsedRows.push({
      rowNumber,
      externalRef,
      xpdReference: xpdRef || null,
      transactionDate: dateStr,
      amount,
      currency,
      poSoNo,
      orderPosition,
      category: mappedCategory,
      externalCategory: [extCategory, extCategoryCode ? `(${extCategoryCode})` : ''].filter(Boolean).join(' ') || extType || null,
      externalType: extType || null,
      merchant: effectiveMerchant,
      customer: '',
      location,
      purpose,
      description,
      from,
      to,
      distance,
      rate,
      unit,
      comment,
      excelEmployee: employeeLabel || employeeEmail || workdayId || uploader.name,
      excelEmail: employeeEmail || null,
      excelWorkdayId: workdayId || null,
      matchedUser: {
        id: matchedUser.id,
        name: matchedUser.name,
        employeeCode: matchedUser.employeeCode,
        role: matchedUser.role,
        matchedBy: matchedUser.matchedBy,
      },
      receiptUrl,
      externallyApproved: Boolean(dateApproved || approvedBy),
      warnings,
    });
  });

  // Check existing externalRef values in database for deduplication
  const refs = parsedRows.map((r) => r.externalRef).filter(Boolean);
  const existingItems = refs.length > 0
    ? await prisma.expenseItem.findMany({
        where: { externalRef: { in: refs } },
        select: {
          externalRef: true,
          claim: { select: { claimNumber: true, poSoNo: true } },
        },
      })
    : [];

  const existingMap = new Map(existingItems.map((it) => [it.externalRef, it.claim]));
  const seenInFile = new Set();

  const rows = parsedRows.map((r) => {
    const existingClaim = existingMap.get(r.externalRef);
    const duplicateInFile = seenInFile.has(r.externalRef);
    seenInFile.add(r.externalRef);

    const isDuplicate = Boolean(existingClaim) || duplicateInFile;
    return {
      ...r,
      isDuplicate,
      duplicateReason: existingClaim
        ? `Already imported in ${existingClaim.claimNumber}`
        : duplicateInFile
        ? 'Duplicate row inside this Excel file'
        : null,
      selected: !isDuplicate && r.amount > 0,
    };
  });

  return {
    sheetName: worksheet.name,
    rows,
  };
}

/**
 * POST /api/expenses/import/preview
 * Upload and parse an Excel file without writing to the database.
 */
async function previewExpenseImport(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Excel (.xlsx) file.' });
    }

    const targetUserId = req.body?.targetUserId ? parseInt(req.body.targetUserId, 10) : null;
    if (!targetUserId) {
      return res.status(400).json({ error: 'Please select a Team Lead before uploading.' });
    }
    const { sheetName, rows } = await parseExcelBuffer(req.file.buffer, req.user, targetUserId);

    if (rows.length === 0) {
      return res.status(400).json({
        error: 'No expense rows were found in the uploaded Excel file.',
      });
    }

    const validCount = rows.filter((r) => !r.isDuplicate && r.amount > 0).length;
    const duplicateCount = rows.filter((r) => r.isDuplicate).length;
    const missingPoCount = rows.filter((r) => !r.poSoNo).length;
    const totalImportableAmount = rows
      .filter((r) => !r.isDuplicate && r.amount > 0)
      .reduce((s, r) => s + r.amount, 0);

    res.json({
      fileName: req.file.originalname,
      sheetName,
      totalRows: rows.length,
      validCount,
      duplicateCount,
      missingPoCount,
      totalImportableAmount,
      rows,
    });
  } catch (err) {
    console.error('Excel import preview error:', err);
    res.status(400).json({
      error: err.message || 'Failed to parse Excel file. Please ensure it is a valid .xlsx export.',
    });
  }
}

/**
 * POST /api/expenses/import/commit
 * Save reviewed/edited Excel rows as Raydoo ExpenseClaim + ExpenseItem records.
 */
async function commitExpenseImport(req, res) {
  try {
    const {
      fileName = 'excel_import.xlsx',
      importStatus = 'APPROVED',
      defaultCustomer = '',
      defaultPurpose = '',
      targetUserId = null,
      rows,
    } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'No rows provided to import.' });
    }

    const targetStatus = importStatus === 'PENDING' ? 'PENDING' : 'APPROVED';
    const selectedRows = rows.filter((r) => r.selected !== false && parseAmount(r.amount) > 0);

    if (selectedRows.length === 0) {
      return res.status(400).json({ error: 'No valid rows selected for import.' });
    }

    // Re-check duplicates in DB for idempotency
    const incomingRefs = selectedRows.map((r) => r.externalRef).filter(Boolean);
    const existingItems = incomingRefs.length > 0
      ? await prisma.expenseItem.findMany({
          where: { externalRef: { in: incomingRefs } },
          select: { externalRef: true },
        })
      : [];
    const existingRefSet = new Set(existingItems.map((i) => i.externalRef));

    const seenRefs = new Set();
    const rowsToInsert = [];
    let skippedCount = 0;

    for (const r of selectedRows) {
      const ref = r.externalRef ? String(r.externalRef).trim() : null;
      if (ref && (existingRefSet.has(ref) || seenRefs.has(ref))) {
        skippedCount += 1;
        continue;
      }
      if (ref) seenRefs.add(ref);
      rowsToInsert.push(r);
    }

    if (rowsToInsert.length === 0) {
      return res.status(400).json({
        error: 'All selected rows have already been imported previously.',
        skippedCount,
      });
    }

    // Load active users & first active Admin (for PENDING fallback approver)
    const [activeUsers, firstAdmin] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, zone: true, leadId: true, role: true },
      }),
      prisma.user.findFirst({
        where: { isActive: true, role: 'ADMIN' },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
    ]);
    const userMap = new Map(activeUsers.map((u) => [u.id, u]));

    if (!targetUserId) {
      return res.status(400).json({ error: 'Please select a Team Lead to dedicate these expenses to.' });
    }
    const parsedId = parseInt(targetUserId, 10);
    const explicitTarget = userMap.get(parsedId);
    if (!explicitTarget || !canAssignToUser(req.user, explicitTarget)) {
      return res.status(403).json({ error: 'Selected Team Lead is not valid or not authorized.' });
    }

    // Group rows by (submittedBy + normalized poSoNo + transactionDate)
    const groupMap = new Map();
    for (const r of rowsToInsert) {
      const rowTargetUserId = explicitTarget.id;

      const poSoNo = (r.poSoNo || '').trim();
      const dateStr = r.transactionDate || toIsoDateOnly(new Date());
      const key = `${rowTargetUserId}::${poSoNo.toUpperCase()}::${dateStr}`;

      if (!groupMap.has(key)) {
        groupMap.set(key, {
          submittedBy: rowTargetUserId,
          poSoNo: poSoNo || null,
          claimDateStr: dateStr,
          customer: (r.customer || defaultCustomer || '').trim() || 'External Import',
          location: (r.location || '').trim() || 'Site Visit',
          purpose: (r.purpose || defaultPurpose || '').trim() || 'Team Lead Site Visit (Imported)',
          items: [],
          receipts: new Set(),
        });
      }

      const grp = groupMap.get(key);
      // Prefer non-placeholder customer/purpose/location if later row in group has one
      if (grp.customer === 'External Import' && (r.customer || '').trim()) {
        grp.customer = r.customer.trim();
      }
      if (grp.purpose === 'Team Lead Site Visit (Imported)' && (r.purpose || '').trim()) {
        grp.purpose = r.purpose.trim();
      }

      const category = VALID_CATEGORIES.includes(String(r.category || '').toUpperCase())
        ? String(r.category).toUpperCase()
        : 'OTHERS';
      const amount = parseAmount(r.amount);
      const expenseDate = parseExcelDate(r.transactionDate) || new Date();

      const desc = (r.description && String(r.description).trim())
        || `Merchant: ${(r.merchant || 'External Import').trim()}${r.comment ? ` | ${r.comment.trim()}` : ''}`;

      if (r.receiptUrl) {
        grp.receipts.add(r.receiptUrl);
      }

      grp.items.push({
        category,
        amount,
        expenseDate,
        description: desc,
        receiptUrl: r.receiptUrl || null,
        externalRef: r.externalRef ? String(r.externalRef).trim() : null,
        externalCategory: r.externalCategory ? String(r.externalCategory).trim() : null,
      });
    }

    const groups = Array.from(groupMap.values());
    const totalImportedAmount = rowsToInsert.reduce((s, r) => s + parseAmount(r.amount), 0);

    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.importBatch.create({
        data: {
          uploadedBy: req.user.id,
          fileName: String(fileName).slice(0, 255),
          totalRows: rows.length,
          importedCount: rowsToInsert.length,
          skippedCount: skippedCount + (rows.length - selectedRows.length),
          claimsCreated: groups.length,
          totalAmount: totalImportedAmount,
        },
      });

      const claimNumbers = await generateClaimNumbersBatch(groups.length, tx);
      const createdClaims = [];

      for (let i = 0; i < groups.length; i++) {
        const grp = groups[i];
        const submitter = userMap.get(grp.submittedBy);
        const totalAmount = grp.items.reduce((s, it) => s + it.amount, 0);
        const claimDate = parseExcelDate(grp.claimDateStr) || new Date();
        const receiptsStr = grp.receipts.size > 0 ? Array.from(grp.receipts).join(',') : null;

        // Determine approval record if PENDING, or audit approval if APPROVED
        let approverId = null;
        if (submitter?.leadId && submitter.leadId !== grp.submittedBy) {
          approverId = submitter.leadId;
        } else if (firstAdmin && firstAdmin.id !== grp.submittedBy) {
          approverId = firstAdmin.id;
        } else {
          approverId = req.user.id;
        }

        const claimData = {
          claimNumber: claimNumbers[i],
          submittedBy: grp.submittedBy,
          claimDate,
          totalAmount,
          status: targetStatus,
          source: 'EXCEL_IMPORT',
          importBatchId: batch.id,
          customer: grp.customer,
          location: grp.location,
          purpose: grp.purpose,
          poSoNo: grp.poSoNo,
          zone: submitter?.zone || null,
          receipts: receiptsStr,
          submittedAt: new Date(),
          items: {
            create: grp.items,
          },
        };

        if (targetStatus === 'PENDING') {
          claimData.approvals = {
            create: {
              approverId,
              action: 'PENDING',
            },
          };
        } else if (targetStatus === 'APPROVED') {
          claimData.approvals = {
            create: {
              approverId: req.user.id,
              action: 'APPROVED',
              comments: `Imported via Excel (${fileName})`,
              actionDate: new Date(),
            },
          };
        }

        const created = await tx.expenseClaim.create({
          data: claimData,
          include: {
            items: true,
            submitter: { select: { id: true, name: true, employeeCode: true } },
          },
        });
        createdClaims.push(created);
      }

      return { batch, createdClaims };
    });

    res.status(201).json({
      message: `Successfully imported ${rowsToInsert.length} expense(s) into ${groups.length} claim(s).`,
      batch: result.batch,
      claims: result.createdClaims,
      importedCount: rowsToInsert.length,
      skippedCount,
      claimsCreated: groups.length,
      totalAmount: totalImportedAmount,
    });
  } catch (err) {
    console.error('Excel import commit error:', err);
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'One or more rows were already imported (duplicate external reference).' });
    }
    res.status(500).json({ error: 'Failed to save imported expenses.' });
  }
}

/**
 * GET /api/expenses/import/history
 * List recent Excel import batches.
 */
async function getImportHistory(req, res) {
  try {
    const where = req.user.role === 'ADMIN' ? {} : { uploadedBy: req.user.id };
    const batches = await prisma.importBatch.findMany({
      where,
      include: {
        uploader: { select: { id: true, name: true, employeeCode: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    res.json({ batches });
  } catch (err) {
    console.error('Get import history error:', err);
    res.status(500).json({ error: 'Failed to load import history.' });
  }
}

/**
 * GET /api/expenses/import/targets
 * List assignable Team Leads only.
 */
async function getImportTargets(req, res) {
  try {
    const where = req.user.role === 'ADMIN'
      ? { isActive: true, role: 'LEAD' }
      : { isActive: true, id: req.user.id, role: 'LEAD' };

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        employeeCode: true,
        role: true,
        zone: true,
        leadId: true,
      },
      orderBy: { name: 'asc' },
    });

    res.json({ users });
  } catch (err) {
    console.error('Get import targets error:', err);
    res.status(500).json({ error: 'Failed to load team leads.' });
  }
}

export {
  previewExpenseImport,
  commitExpenseImport,
  getImportHistory,
  getImportTargets,
};
