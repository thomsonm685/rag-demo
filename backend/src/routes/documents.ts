import { Router } from 'express';
import { getDocument, listDocuments, uploadDocument } from '../controllers/documentController.js';
import { createUploader, DOCUMENT_TYPES, withUploadErrors } from '../middleware/upload.js';
import { requireAuth } from '../auth/index.js';

const router: Router = Router();

// Filings only — the default uploader allows images and video, which this route must not.
const uploadFiling = createUploader({ allowed: DOCUMENT_TYPES, maxSizeMb: 25 });

router.get('/', requireAuth, listDocuments);
router.get('/:documentId', requireAuth, getDocument);
router.post('/', requireAuth, withUploadErrors(uploadFiling.single('file')), uploadDocument);

export default router;
