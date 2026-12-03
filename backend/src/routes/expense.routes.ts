import { Router } from 'express';
import path from 'path';
import multer from 'multer';
import {
  getExpenses,
  getExpense,
  createExpense,
  updateExpense,
  deleteExpense,
  submitExpense,
  linkExpenseToWork,
} from '../controllers/expense/expense.controller';
import {
  previewExpenseImport,
  commitExpenseImport,
  getImportHistory,
  getImportTargets,
} from '../controllers/expense/import.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import { upload, receiptUpload } from '../config/multer';

const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req: any, file: any, cb: any) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ];
    if (ext === '.xlsx' || ext === '.xls' || allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only Excel (.xlsx / .xls) files are allowed.'), false);
    }
  },
});

const router = Router();

router.use(authenticate);

// Excel Import Routes (Must come before /:id)
router.get('/import/targets', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), getImportTargets as any);
router.get('/import/history', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), getImportHistory as any);
router.post('/import/preview', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), excelUpload.single('file'), previewExpenseImport as any);
router.post('/import/commit', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), commitExpenseImport as any);

router.get('/', getExpenses);
router.get('/:id', getExpense);
router.post('/', createExpense);
router.put('/:id', updateExpense);
router.delete('/:id', deleteExpense);
router.post('/:id/submit', submitExpense);
router.patch('/:id/link', linkExpenseToWork);

const formatUploadedReceipt = (file: Express.Multer.File) => ({
  url: `/storage/images/receipts/${file.filename}`,
  filename: file.filename,
  originalName: file.originalname,
  size: file.size,
  type: file.mimetype,
});

// Receipt upload (single & batch)
router.post('/upload/receipt', receiptUpload.single('receipt'), (req: any, res: any) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }
  res.json(formatUploadedReceipt(req.file));
});

router.post('/upload/receipts', receiptUpload.array('receipts', 10), (req: any, res: any) => {
  const files = (req.files as Express.Multer.File[]) || [];
  if (!files.length) {
    return res.status(400).json({ error: 'No files uploaded.' });
  }
  res.json({
    files: files.map(formatUploadedReceipt),
  });
});

export default router;
