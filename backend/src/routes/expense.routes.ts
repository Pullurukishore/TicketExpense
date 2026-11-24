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
} from '../controllers/expense/expense.controller';
import {
  previewExpenseImport,
  commitExpenseImport,
  getImportHistory,
  getImportTargets,
} from '../controllers/expense/import.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';
import { upload } from '../config/multer';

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

// Receipt upload
router.post('/upload/receipt', upload.single('receipt'), (req: any, res: any) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }
  res.json({
    url: `/images/${req.file.filename}`,
    filename: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size,
    type: req.file.mimetype,
  });
});

export default router;
