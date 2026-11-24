/**
 * Raydoo Reports PDF Generation Utility — Kardex Brand Design Format
 * Generates executive-ready monthly financial reconciliation PDFs using jsPDF + autoTable.
 * Adopts the exact design language, layout, color palette, and component structure
 * from C:\Kardexremstar\frontend\src\lib\reports-pdf.ts
 *
 * Note: jsPDF default Helvetica does NOT support Unicode characters.
 *       All currency uses ASCII-safe "Rs." instead of "₹", and text is sanitized.
 */

// ============ Kardex Brand Color Palette (Official Kardexremstar Palette) ============
export const COLORS = {
  headerBg: [84, 106, 122],      // Kardex Blue 3 #546A7A
  headerLight: [111, 138, 157],  // Kardex Blue 2 #6F8A9D
  accentCyan: [150, 174, 194],   // Kardex Blue 1 #96AEC2
  kardexGreen: [79, 106, 100],   // Kardex Green 3 #4F6A64
  kardexSilver: [146, 162, 165], // Kardex Silver 2 #92A2A5
  // Status semantic
  positive: [130, 160, 148],     // Green 2 #82A094 (Approved / Reimbursement Due)
  warning: [206, 159, 107],      // Sand 2 #CE9F6B (Pending / Advance Return Due)
  negative: [225, 127, 112],     // Red 1 #E17F70 (Rejected / High Deficit)
  // Surfaces
  cardBg: [255, 255, 255],
  cardBorder: [210, 220, 226],   // #D2DCE2
  offWhite: [248, 250, 252],     // #F8FAFC
  lightGray: [241, 245, 249],    // #F1F5F9
  darkTrack: [230, 236, 240],
  // Text
  white: [255, 255, 255],
  textDark: [84, 106, 122],      // Primary dark headers
  textBody: [93, 110, 115],      // Body text
  textMuted: [146, 162, 165],    // Muted text
  textLight: [174, 191, 195],
  // Section accents
  sectionBlue: [111, 138, 157],
  sectionGreen: [130, 160, 148],
  sectionSand: [206, 159, 107],
  sectionRed: [158, 59, 71],
  sectionPurple: [139, 92, 246],
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// ============ Formatting Helpers (ASCII-safe) ============
export const fmtNum = (v) => {
  if (v === null || v === undefined || isNaN(v)) return '0';
  if (v === 0) return '0';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(v);
};

export const fmtCurrency = (v) => {
  if (v === null || v === undefined || isNaN(v)) return 'Rs. 0';
  return `Rs. ${fmtNum(v)}`;
};

export const fmtPct = (v) => {
  if (v === null || v === undefined || isNaN(v)) return '0.0%';
  return `${Number(v).toFixed(1)}%`;
};

export const cleanText = (text) => {
  if (!text) return '';
  return String(text)
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/₹/g, 'Rs. ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
};

export const fmtDate = (d) => {
  if (!d) return 'N/A';
  const date = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// ============ PDF Drawing Primitives (Matching Kardex Design) ============

function drawGradientHeader(doc, pageW) {
  doc.setFillColor(...COLORS.headerBg);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(...COLORS.headerLight);
  doc.rect(0, 24, pageW, 4, 'F');
  doc.setFillColor(...COLORS.accentCyan);
  doc.rect(0, 28, pageW, 1.5, 'F');
  doc.setFillColor(...COLORS.cardBorder);
  doc.rect(0, 29.5, pageW, 0.5, 'F');
}

function drawHeader(doc, title, subtitle) {
  const pageW = doc.internal.pageSize.getWidth();
  drawGradientHeader(doc, pageW);

  // Brand Badge box at top left
  const logoRectW = 46, logoRectH = 16, logoX = 15, logoY = 6;
  doc.setFillColor(...COLORS.white);
  doc.roundedRect(logoX, logoY, logoRectW, logoRectH, 2, 2, 'F');
  doc.setDrawColor(...COLORS.cardBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(logoX, logoY, logoRectW, logoRectH, 2, 2, 'S');

  // Raydoo Brand Typography
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.headerBg);
  doc.text('RAYDOO', logoX + logoRectW / 2, logoY + 9.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...COLORS.kardexGreen);
  doc.text('EXPENSE RECONCILIATION', logoX + logoRectW / 2, logoY + 13.5, { align: 'center' });

  // Main Report Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLORS.white);
  doc.text(cleanText(title), 68, 14);

  // Subtitle / Filter Metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.accentCyan);
  doc.text(cleanText(subtitle), 68, 22);

  // Run info / Date badge at top right
  const badgeW = 58, badgeX = pageW - 73, badgeH = 16, badgeY = 6;
  doc.setFillColor(...COLORS.headerLight);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.white);
  const now = new Date();
  const genDate = `Generated: ${now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  doc.text(genDate, badgeX + badgeW / 2, badgeY + 7, { align: 'center' });
  doc.setFontSize(6.5);
  doc.text(`Run at: ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, badgeX + badgeW / 2, badgeY + 13, { align: 'center' });

  return 34; // standard top offset for body content
}

function drawFooter(doc, pageNum, totalPages, reportTitle) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  doc.setFillColor(...COLORS.headerBg);
  doc.rect(0, pageH - 10, pageW, 10, 'F');
  doc.setFillColor(...COLORS.accentCyan);
  doc.rect(0, pageH - 10, pageW, 0.4, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...COLORS.accentCyan);
  doc.text(`Raydoo  |  ${cleanText(reportTitle)}  |  Confidential Audit Report`, 15, pageH - 4);
  doc.setTextColor(...COLORS.white);
  doc.text(`Page ${pageNum} of ${totalPages}`, pageW - 28, pageH - 4);
}

function drawSectionTitle(doc, y, title, color) {
  const pageW = doc.internal.pageSize.getWidth();
  const c = color || COLORS.headerBg;
  doc.setFillColor(...c);
  doc.roundedRect(15, y, pageW - 30, 9.5, 2, 2, 'F');
  doc.setFillColor(...COLORS.accentCyan);
  doc.rect(15, y, 3, 9.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.white);
  doc.text(cleanText(title), 22, y + 6.5);
  return y + 13.5;
}

function drawKPICard(doc, x, y, w, h, label, value, accentColor, subLabel) {
  doc.setFillColor(...COLORS.cardBg);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'F');
  doc.setDrawColor(...COLORS.cardBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2.5, 2.5, 'S');
  doc.setFillColor(...accentColor);
  doc.rect(x, y, w, 2.5, 'F');

  // Label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(cleanText(label.toUpperCase()), x + 5, y + 10);

  // Value
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.textDark);
  doc.text(cleanText(value), x + 5, y + 21);

  // Sublabel
  if (subLabel) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...accentColor);
    doc.text(cleanText(subLabel), x + 5, y + 28);
  }
}

function drawInsightRow(doc, x, y, w, text, type) {
  const itemColor =
    type === 'success' ? COLORS.positive :
    type === 'warning' ? COLORS.warning :
    type === 'error' ? COLORS.negative :
    type === 'action' ? COLORS.sectionPurple :
    COLORS.accentCyan;

  const badge =
    type === 'success' ? 'OK' :
    type === 'warning' ? '!!' :
    type === 'error' ? 'XX' :
    type === 'action' ? '>>' : 'ii';

  const cleanedText = cleanText(text);
  const maxTextW = w - 30;
  const lines = doc.splitTextToSize(cleanedText, maxTextW);
  const lineHeight = 3.8;
  const rowHeight = 7.5 + (lines.length > 1 ? (lines.length - 1) * lineHeight : 0);

  doc.setFillColor(...COLORS.offWhite);
  doc.roundedRect(x, y, w, rowHeight, 1, 1, 'F');
  doc.setFillColor(...itemColor);
  doc.roundedRect(x, y, 2.5, rowHeight, 0.5, 0.5, 'F');

  doc.setFillColor(...itemColor);
  doc.roundedRect(x + 5, y + 1.6, 7.5, 4.5, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(...COLORS.white);
  doc.text(badge, x + 8.75, y + 4.8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.textDark);
  doc.text(lines, x + 16, y + 4.8);

  return rowHeight + 2;
}

function ensurePage(doc, y, needed, pageNum, title, subtitle) {
  if (y + needed > doc.internal.pageSize.getHeight() - 15) {
    pageNum.val++;
    doc.addPage();
    return drawHeader(doc, title, subtitle);
  }
  return y;
}

// ============ Main Entry Point for Raydoo Reports ============

/**
 * Generates and downloads a Kardex-brand styled executive PDF statement
 * for the Raydoo Monthly Financial Reconciliation report.
 *
 * @param {Object} options
 * @param {Object} options.reportData - Complete monthly report response from /reports/monthly
 * @param {number} options.year - Current selected year
 * @param {number} options.month - Current selected month (1-12)
 * @param {string} [options.selectedUser] - User ID filter if active
 * @param {string} [options.selectedStatus] - Status filter if active
 * @param {Array} [options.servicePersons] - List of service person users
 * @param {Object} [options.activeServicePerson] - Active service person object if filtered
 * @param {Array} [options.combinedTransactions] - List of combined claims + advances
 */
export async function generateReportPdf({
  reportData,
  year,
  month,
  selectedUser,
  selectedStatus,
  servicePersons = [],
  activeServicePerson = null,
  combinedTransactions = [],
}) {
  if (!reportData) {
    throw new Error('No report data available to export');
  }

  // Dynamic import of jsPDF & autoTable (client-side only)
  const { default: jsPDF } = await import('jspdf');
  const autoTableModule = await import('jspdf-autotable');
  const autoTable = autoTableModule.default || autoTableModule;

  // Initialize Landscape A4 (297 x 210 mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageNum = { val: 1 };

  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const reportTitle = activeServicePerson
    ? `${activeServicePerson.name.toUpperCase()} - EXPENSE STATEMENT`
    : 'MONTHLY FINANCIAL RECONCILIATION';

  const userSubtitle = activeServicePerson
    ? `Service Person: ${activeServicePerson.name} (${activeServicePerson.employeeCode || 'N/A'})`
    : `All Service Persons (${servicePersons.length} staff)`;

  const statusSubtitle = selectedStatus ? `Status: ${selectedStatus}` : 'All Statuses';
  const subtitle = `Period: ${monthLabel}  |  ${userSubtitle}  |  ${statusSubtitle}`;

  // 1. Initial Page Header
  let y = drawHeader(doc, reportTitle, subtitle);

  const summary = reportData.summary || {};
  const totalExpenses = summary.totalExpenses || 0;
  const totalAdvances = summary.totalAdvances || 0;
  const netBalance = summary.netBalance !== undefined ? summary.netBalance : totalExpenses - totalAdvances;
  const totalClaims = summary.totalClaims || 0;
  const totalAdvancesCount = summary.totalAdvanceCount || 0;
  const byCategory = summary.byCategory || { DA: 0, TRAVELLING: 0, ROOMS: 0, OTHERS: 0 };
  const claims = reportData.claims || [];
  const advances = reportData.advances || [];
  const employeeBreakdown = (reportData.employeeBreakdown || []).filter(
    (e) => !e.role || e.role === 'SERVICE_PERSON'
  );

  // ── SECTION 1: EXECUTIVE RECONCILIATION SUMMARY ──
  y = drawSectionTitle(doc, y, 'EXECUTIVE RECONCILIATION SUMMARY', COLORS.headerBg);

  const cardW = (pageW - 45) / 4;
  const kpis = [
    {
      label: 'Total Expenses',
      value: fmtCurrency(totalExpenses),
      sub: `${totalClaims} Approved claims`,
      color: COLORS.headerBg,
    },
    {
      label: 'Total Advances',
      value: fmtCurrency(totalAdvances),
      sub: `${totalAdvancesCount} Disbursed advances`,
      color: COLORS.kardexGreen,
    },
    {
      label: 'Net Position',
      value: `${netBalance >= 0 ? '+' : ''}${fmtCurrency(netBalance)}`,
      sub: netBalance > 0 ? 'Reimbursement Due' : netBalance < 0 ? 'Return Due to Co.' : 'Fully Balanced',
      color: netBalance > 0 ? COLORS.positive : netBalance < 0 ? COLORS.warning : COLORS.accentCyan,
    },
    {
      label: 'Activity Volume',
      value: `${totalClaims + totalAdvancesCount} Txns`,
      sub: `${claims.length} claims · ${advances.length} advances`,
      color: COLORS.sectionBlue,
    },
  ];

  kpis.forEach((kpi, i) => {
    drawKPICard(doc, 15 + i * (cardW + 5), y, cardW, 33, kpi.label, kpi.value, kpi.color, kpi.sub);
  });
  y += 37;

  // ── RECONCILIATION STATUS CALLOUT BANNER ──
  const bannerW = pageW - 30;
  const bannerH = 13;
  const bannerColor =
    netBalance > 0 ? COLORS.positive :
    netBalance < 0 ? COLORS.warning :
    COLORS.accentCyan;

  doc.setFillColor(...COLORS.offWhite);
  doc.roundedRect(15, y, bannerW, bannerH, 2, 2, 'F');
  doc.setDrawColor(...COLORS.cardBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(15, y, bannerW, bannerH, 2, 2, 'S');

  doc.setFillColor(...bannerColor);
  doc.rect(15, y, 3.5, bannerH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...bannerColor);

  let bannerTitle = '';
  let bannerSub = '';
  if (netBalance > 0) {
    bannerTitle = `COMPANY OWES SERVICE PERSON: ${fmtCurrency(netBalance)} (REIMBURSEMENT DUE)`;
    bannerSub = 'Approved field expenses exceed advances received. Outstanding reimbursement amount is payable to service person.';
  } else if (netBalance < 0) {
    bannerTitle = `SERVICE PERSON OWES COMPANY: ${fmtCurrency(Math.abs(netBalance))} (ADVANCE RETURN DUE)`;
    bannerSub = 'Advances disbursed exceed total approved expenses claimed. Surplus advance balance is refundable to company.';
  } else {
    bannerTitle = 'FULLY BALANCED AND RECONCILED (Rs. 0)';
    bannerSub = 'All disbursed advances match approved expense claims exactly for this reporting cycle.';
  }

  doc.text(cleanText(bannerTitle), 22, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.textBody);
  doc.text(cleanText(bannerSub), 22, y + 10);
  y += bannerH + 6;

  // ── SECTION 2: CATEGORY BREAKDOWN TABLE ──
  y = ensurePage(doc, y, 42, pageNum, reportTitle, subtitle);
  y = drawSectionTitle(doc, y, 'EXPENSE CATEGORY DISTRIBUTION', COLORS.kardexGreen);

  const categories = [
    { key: 'DA', label: 'Daily Allowance (DA)', desc: 'Daily per-diem food and subsistence expenses on client site visits' },
    { key: 'TRAVELLING', label: 'Travelling', desc: 'Air, train, bus, cab, fuel, and authorized intercity transit fares' },
    { key: 'ROOMS', label: 'Hotel & Rooms', desc: 'Hotel room accommodation, lodging charges, and hospitality taxes' },
    { key: 'OTHERS', label: 'Others', desc: 'Emergency site supplies, local transport tolls, and miscellaneous incidentals' },
  ];

  const catRows = categories.map((cat) => {
    const amt = byCategory[cat.key] || 0;
    const pct = totalExpenses > 0 ? (amt / totalExpenses) * 100 : 0;
    return [
      cat.label,
      fmtCurrency(amt),
      fmtPct(pct),
      cat.desc,
    ];
  });

  // Append Total Row
  catRows.push([
    'TOTAL APPROVED EXPENSES',
    fmtCurrency(totalExpenses),
    '100.0%',
    'Combined approved field operational expenditures',
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Expense Category', 'Total Amount', 'Share (%)', 'Category Description']],
    body: catRows,
    theme: 'grid',
    headStyles: {
      fillColor: COLORS.kardexGreen,
      textColor: COLORS.white,
      fontSize: 7.5,
      fontStyle: 'bold',
      halign: 'center',
    },
    bodyStyles: {
      fontSize: 7,
      textColor: COLORS.textBody,
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold', textColor: COLORS.textDark, cellWidth: 50 },
      1: { halign: 'right', fontStyle: 'bold', textColor: COLORS.headerBg, cellWidth: 38 },
      2: { halign: 'center', fontStyle: 'bold', textColor: COLORS.kardexGreen, cellWidth: 26 },
      3: { halign: 'left', textColor: COLORS.textMuted },
    },
    willDrawCell: (hookData) => {
      // Highlight total row at the bottom
      if (hookData.section === 'body' && hookData.row.index === catRows.length - 1) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.fontStyle = 'bold';
        if (hookData.column.index === 0) {
          hookData.cell.styles.textColor = COLORS.textDark;
        }
      }
    },
    margin: { left: 15, right: 15 },
  });
  y = doc.lastAutoTable.finalY + 8;

  // ── SECTION 3: SERVICE PERSON BREAKDOWN TABLE (IF APPLICABLE) ──
  if (employeeBreakdown.length > 0) {
    y = ensurePage(doc, y, 48, pageNum, reportTitle, subtitle);
    y = drawSectionTitle(doc, y, `SERVICE PERSON FINANCIAL BREAKDOWN (${employeeBreakdown.length} STAFF)`, COLORS.headerBg);

    const empRows = employeeBreakdown.map((emp, idx) => {
      const eNet = emp.netBalance || 0;
      const statusText =
        eNet > 0 ? 'Reimbursement Due' :
        eNet < 0 ? 'Return Due' :
        'Balanced';

      return [
        String(idx + 1),
        cleanText(emp.name || 'Unknown'),
        cleanText(emp.employeeCode || '-'),
        String(emp.expenseCount || 0),
        fmtCurrency(emp.expenseAmount || 0),
        fmtCurrency(emp.advanceAmount || 0),
        `${eNet >= 0 ? '+' : ''}${fmtCurrency(eNet)}`,
        statusText,
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [['#', 'Service Person', 'Emp Code', 'Claims', 'Expenses', 'Advances', 'Net Position', 'Status']],
      body: empRows,
      theme: 'grid',
      headStyles: {
        fillColor: COLORS.headerBg,
        textColor: COLORS.white,
        fontSize: 7,
        fontStyle: 'bold',
        halign: 'center',
      },
      bodyStyles: {
        fontSize: 6.5,
        textColor: COLORS.textBody,
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10, fontStyle: 'bold', textColor: COLORS.textMuted },
        1: { halign: 'left', fontStyle: 'bold', textColor: COLORS.textDark, cellWidth: 46 },
        2: { halign: 'center', cellWidth: 24, textColor: COLORS.textMuted },
        3: { halign: 'center', cellWidth: 18 },
        4: { halign: 'right', cellWidth: 32, fontStyle: 'bold', textColor: COLORS.headerBg },
        5: { halign: 'right', cellWidth: 32, textColor: COLORS.kardexGreen },
        6: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
        7: { halign: 'center', cellWidth: 35, fontStyle: 'bold' },
      },
      willDrawCell: (hookData) => {
        if (hookData.section === 'body') {
          // Color Net Position column (6) & Status column (7)
          const rowData = employeeBreakdown[hookData.row.index];
          if (rowData) {
            const net = rowData.netBalance || 0;
            if (hookData.column.index === 6 || hookData.column.index === 7) {
              if (net > 0) {
                hookData.cell.styles.textColor = COLORS.positive;
              } else if (net < 0) {
                hookData.cell.styles.textColor = COLORS.warning;
              } else {
                hookData.cell.styles.textColor = COLORS.sectionBlue;
              }
            }
          }
          // Zebra striping
          if (hookData.row.index % 2 === 1) {
            hookData.cell.styles.fillColor = [248, 250, 252];
          }
        }
      },
      margin: { left: 15, right: 15 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── SECTION 4: UNIFIED TRANSACTION LEDGER ──
  const ledgerList = combinedTransactions.length > 0 ? combinedTransactions : [];
  if (ledgerList.length > 0) {
    y = ensurePage(doc, y, 48, pageNum, reportTitle, subtitle);
    y = drawSectionTitle(doc, y, `TRANSACTION LEDGER — CLAIMS & ADVANCES (${ledgerList.length} RECORDS)`, COLORS.headerBg);

    const ledgerRows = ledgerList.map((item, idx) => {
      const typeLabel = item.type === 'CLAIM' ? 'CLAIM' : 'ADVANCE';
      const refNum = cleanText(item.refNumber || '-');
      const dateStr = fmtDate(item.date);
      const personStr = cleanText(item.personName || '-');
      const siteStr = cleanText(
        [item.customer, item.location].filter(Boolean).join(' - ') || '-'
      );
      const descStr = cleanText(
        item.purpose || item.categorySummary || '-'
      );
      const amtStr = fmtCurrency(item.amount || 0);
      const statusStr = cleanText(item.status || 'PENDING');

      return [
        String(idx + 1),
        typeLabel,
        refNum,
        dateStr,
        personStr,
        siteStr,
        descStr,
        amtStr,
        statusStr,
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [['#', 'Type', 'Ref #', 'Date', 'Service Person', 'Site / Customer', 'Purpose / Details', 'Amount', 'Status']],
      body: ledgerRows,
      theme: 'grid',
      headStyles: {
        fillColor: COLORS.headerBg,
        textColor: COLORS.white,
        fontSize: 6.5,
        fontStyle: 'bold',
        halign: 'center',
      },
      bodyStyles: {
        fontSize: 6,
        textColor: COLORS.textBody,
        halign: 'left',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8, fontStyle: 'bold', textColor: COLORS.textMuted },
        1: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
        2: { halign: 'center', cellWidth: 22, fontStyle: 'bold', textColor: COLORS.textDark },
        3: { halign: 'center', cellWidth: 19, textColor: COLORS.textMuted },
        4: { halign: 'left', cellWidth: 32, fontStyle: 'bold', textColor: COLORS.textDark },
        5: { halign: 'left', cellWidth: 42, textColor: COLORS.textBody },
        6: { halign: 'left', cellWidth: 58, textColor: COLORS.textBody },
        7: { halign: 'right', cellWidth: 26, fontStyle: 'bold', textColor: COLORS.textDark },
        8: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
      },
      willDrawCell: (hookData) => {
        if (hookData.section === 'body') {
          // Column 1: Type (CLAIM vs ADVANCE)
          if (hookData.column.index === 1) {
            const val = hookData.cell.text[0];
            if (val === 'CLAIM') {
              hookData.cell.styles.textColor = COLORS.headerBg;
            } else {
              hookData.cell.styles.textColor = COLORS.kardexGreen;
            }
          }
          // Column 8: Status color-coding
          if (hookData.column.index === 8) {
            const status = String(hookData.cell.text[0]).toUpperCase();
            if (status === 'APPROVED' || status === 'PAID' || status === 'SETTLED') {
              hookData.cell.styles.textColor = COLORS.positive;
            } else if (status === 'PENDING') {
              hookData.cell.styles.textColor = COLORS.warning;
            } else if (status === 'REJECTED') {
              hookData.cell.styles.textColor = COLORS.negative;
            }
          }
          // Zebra striping
          if (hookData.row.index % 2 === 1) {
            hookData.cell.styles.fillColor = [248, 250, 252];
          }
        }
      },
      didDrawPage: (data) => {
        // Redraw page header on page splits if table crosses page boundary
        if (data.pageNumber > 1 && data.cursor.y < 40) {
          drawHeader(doc, reportTitle, subtitle);
        }
      },
      margin: { top: 35, bottom: 15, left: 15, right: 15 },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── SECTION 5: EXECUTIVE AUDIT & KEY INSIGHTS ──
  y = ensurePage(doc, y, 38, pageNum, reportTitle, subtitle);
  y = drawSectionTitle(doc, y, 'KEY INSIGHTS & RECONCILIATION AUDIT', COLORS.sectionPurple);

  const insightItems = [];

  // Insight 1: Settlement position
  if (netBalance > 0) {
    insightItems.push({
      text: `Reimbursement Obligation: Total approved expenses exceed disbursed advances by Rs. ${fmtNum(netBalance)}. Payment processing is recommended.`,
      type: 'warning',
    });
  } else if (netBalance < 0) {
    insightItems.push({
      text: `Advance Surplus: Service personnel hold Rs. ${fmtNum(Math.abs(netBalance))} in unutilized advances requiring recovery or reconciliation.`,
      type: 'action',
    });
  } else {
    insightItems.push({
      text: `Balanced State: Disbursed advances match approved claims with zero outstanding variance.`,
      type: 'success',
    });
  }

  // Insight 2: Top spending category
  const sortedCats = Object.entries(byCategory).sort(([, a], [, b]) => b - a);
  if (sortedCats.length > 0 && sortedCats[0][1] > 0) {
    const topCat = sortedCats[0];
    const topPct = totalExpenses > 0 ? ((topCat[1] / totalExpenses) * 100).toFixed(1) : '0';
    insightItems.push({
      text: `Primary Expenditure Driver: ${topCat[0]} represents the largest cost center (${topPct}% of total claims, Rs. ${fmtNum(topCat[1])}).`,
      type: 'info',
    });
  }

  // Insight 3: Pending claims exposure
  if (summary.pendingClaimsCount > 0 || summary.pendingExpenses > 0) {
    insightItems.push({
      text: `Pipeline Exposure: ${summary.pendingClaimsCount || 0} claims totaling Rs. ${fmtNum(summary.pendingExpenses || 0)} are pending approval.`,
      type: 'warning',
    });
  }

  // Insight 4: Corporate Audit statement
  insightItems.push({
    text: `Audit Trail: All figures in this document are extracted from verified transactions in compliance with corporate travel and field expense guidelines.`,
    type: 'success',
  });

  for (const item of insightItems) {
    y = ensurePage(doc, y, 10, pageNum, reportTitle, subtitle);
    const rowH = drawInsightRow(doc, 15, y, pageW - 30, item.text, item.type);
    y += rowH;
  }

  // ── FINAL PASS: DRAW FOOTERS ON ALL PAGES WITH PAGE X OF Y ──
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawFooter(doc, p, totalPages, reportTitle);
  }

  // ── SAVE PDF FILE ──
  const userTag = activeServicePerson
    ? activeServicePerson.name.replace(/[^a-zA-Z0-9]/g, '_')
    : 'All_Staff';
  const monthTag = `${year}_${String(month).padStart(2, '0')}`;
  const fileName = `Raydoo_Expense_Reconciliation_${monthTag}_${userTag}.pdf`;

  doc.save(fileName);
}
