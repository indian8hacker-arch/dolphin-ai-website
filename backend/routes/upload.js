const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const AdmZip = require('adm-zip');
const { v4: uuidv4 } = require('uuid');

// Allowed file extensions
const ALLOWED_EXTENSIONS = new Set([
  '.py', '.js', '.jsx', '.ts', '.tsx', '.html', '.htm', '.css',
  '.txt', '.json', '.md', '.xml', '.yaml', '.yml', '.csv', '.log',
  '.zip', '.c', '.cpp', '.h', '.hpp', '.java', '.rb', '.go', '.rs',
  '.sh', '.sql', '.ini', '.toml', '.cfg', '.conf'
]);

// Dangerous extensions that should never be processed
const DANGEROUS_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.php', '.asp', '.aspx',
  '.jsp', '.jar', '.class', '.dll', '.so', '.dylib', '.msi', '.deb',
  '.rpm', '.app', '.scr', '.vbs', '.psm1', '.psd1'
]);

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10485760, // 10 MB
    files: 20
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    if (DANGEROUS_EXTENSIONS.has(ext)) {
      return cb(new Error(`File type ${ext} is not allowed for security reasons`), false);
    }

    if (!ALLOWED_EXTENSIONS.has(ext) && ext !== '.zip') {
      return cb(new Error(`File type ${ext} is not supported`), false);
    }

    cb(null, true);
  }
});

// Upload single or multiple files
router.post('/', upload.array('files', 20), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const results = [];

    for (const file of req.files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const fileId = uuidv4();

      if (ext === '.zip') {
        // Handle ZIP files - extract in memory
        try {
          const zip = new AdmZip(file.buffer);
          const zipEntries = zip.getEntries();
          const extractedFiles = [];

          for (const entry of zipEntries) {
            if (entry.isDirectory) continue;

            const entryExt = path.extname(entry.entryName).toLowerCase();
            if (DANGEROUS_EXTENSIONS.has(entryExt)) continue;
            if (!ALLOWED_EXTENSIONS.has(entryExt) && entryExt !== '.zip') continue;

            const content = entry.getData().toString('utf-8');
            extractedFiles.push({
              name: entry.entryName,
              size: entry.header.size,
              content: content,
              type: 'text'
            });
          }

          results.push({
            id: fileId,
            name: file.originalname,
            size: file.size,
            type: 'zip',
            extractedFiles: extractedFiles,
            extractedCount: extractedFiles.length
          });
        } catch (zipError) {
          results.push({
            id: fileId,
            name: file.originalname,
            size: file.size,
            type: 'zip',
            error: 'Failed to extract ZIP file',
            extractedFiles: [],
            extractedCount: 0
          });
        }
      } else {
        // Handle text files
        let content = '';
        try {
          content = file.buffer.toString('utf-8');
        } catch (e) {
          content = '[Binary file - cannot read as text]';
        }

        results.push({
          id: fileId,
          name: file.originalname,
          size: file.size,
          type: 'file',
          content: content,
          extension: ext
        });
      }
    }

    res.json({
      success: true,
      files: results,
      message: `${results.length} file(s) processed successfully`
    });

  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error.message || 'Upload failed' });
  }
});

// Get uploaded file info (for download)
router.get('/:fileId', (req, res) => {
  const filePath = path.join(__dirname, '..', 'uploads', req.params.fileId);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.download(filePath);
});

module.exports = router;
