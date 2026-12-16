const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs-extra');
const AdmZip = require('adm-zip');
const { v4: uuidv4 } = require('uuid');

const PROJECTS_DIR = path.join(__dirname, '..', 'projects');

// Ensure projects directory exists
fs.ensureDirSync(PROJECTS_DIR);

// Sanitize a project name to be filesystem-safe
function safeProjectName(name) {
  return String(name || '').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 100) || 'project';
}

// GET /api/project - list all projects
router.get('/', (req, res) => {
  try {
    const entries = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true });
    const projects = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const projectDir = path.join(PROJECTS_DIR, entry.name);
      const metaPath = path.join(projectDir, 'meta.json');
      let meta = { name: entry.name, createdAt: 0, updatedAt: 0, files: [] };
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      } catch (e) {
        // no meta file
      }
      projects.push({
        id: entry.name,
        name: meta.name || entry.name,
        createdAt: meta.createdAt || 0,
        updatedAt: meta.updatedAt || 0,
        fileCount: meta.files ? meta.files.length : 0
      });
    }

    projects.sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ projects: projects });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to list projects' });
  }
});

// POST /api/project - create a new project
router.post('/', (req, res) => {
  try {
    const { name, files = {} } = req.body;
    const id = safeProjectName(name || 'project_' + Date.now());
    const projectDir = path.join(PROJECTS_DIR, id);

    if (fs.existsSync(projectDir)) {
      return res.status(409).json({ error: 'Project already exists' });
    }

    fs.ensureDirSync(projectDir);

    // Write files
    const fileList = [];
    for (const fileName of Object.keys(files)) {
      const safeName = path.basename(String(fileName));
      const filePath = path.join(projectDir, safeName);
      fs.writeFileSync(filePath, files[fileName] || '');
      fileList.push({ name: safeName, size: Buffer.byteLength(files[fileName] || '', 'utf-8') });
    }

    const meta = {
      name: name || id,
      id: id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      files: fileList
    };
    fs.writeFileSync(path.join(projectDir, 'meta.json'), JSON.stringify(meta, null, 2));

    res.json({ success: true, project: meta });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to create project' });
  }
});

// GET /api/project/:id - get project details and file tree
router.get('/:id', (req, res) => {
  try {
    const id = req.params.id;
    const projectDir = path.join(PROJECTS_DIR, id);

    if (!fs.existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const metaPath = path.join(projectDir, 'meta.json');
    let meta = { name: id, createdAt: 0, updatedAt: 0, files: [] };
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    } catch (e) { /* no meta */ }

    // Build file tree
    const fileTree = buildFileTree(projectDir);

    res.json({
      id: id,
      name: meta.name || id,
      createdAt: meta.createdAt || 0,
      updatedAt: meta.updatedAt || 0,
      files: fileTree
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to get project' });
  }
});

// GET /api/project/:id/file - get a single file's content
router.get('/:id/file', (req, res) => {
  try {
    const id = req.params.id;
    const file = req.query.file;
    if (!file) return res.status(400).json({ error: 'file query param required' });

    const projectDir = path.join(PROJECTS_DIR, id);
    const filePath = path.join(projectDir, path.basename(file));

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    res.json({ name: path.basename(file), content: content, size: content.length });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to read file' });
  }
});

// POST /api/project/:id/file - create or update a file
router.post('/:id/file', (req, res) => {
  try {
    const id = req.params.id;
    const { name, content } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });

    const projectDir = path.join(PROJECTS_DIR, id);
    if (!fs.existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const filePath = path.join(projectDir, path.basename(name));
    fs.writeFileSync(filePath, content || '');

    // Update meta
    const metaPath = path.join(projectDir, 'meta.json');
    let meta = { name: id, files: [] };
    try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')); } catch (e) {}
    meta.updatedAt = Date.now();

    const existing = meta.files.findIndex(f => f.name === path.basename(name));
    const fileInfo = { name: path.basename(name), size: Buffer.byteLength(content || '', 'utf-8') };
    if (existing >= 0) meta.files[existing] = fileInfo;
    else meta.files.push(fileInfo);
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));

    res.json({ success: true, file: fileInfo });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to write file' });
  }
});

// DELETE /api/project/:id/file - delete a file
router.delete('/:id/file', (req, res) => {
  try {
    const id = req.params.id;
    const file = req.query.file;
    if (!file) return res.status(400).json({ error: 'file query param required' });

    const projectDir = path.join(PROJECTS_DIR, id);
    const filePath = path.join(projectDir, path.basename(file));

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    fs.removeSync(filePath);

    // Update meta
    const metaPath = path.join(projectDir, 'meta.json');
    let meta = { files: [] };
    try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')); } catch (e) {}
    meta.files = meta.files.filter(f => f.name !== path.basename(file));
    meta.updatedAt = Date.now();
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to delete file' });
  }
});

// POST /api/project/:id/zip - download project as ZIP
router.post('/:id/zip', (req, res) => {
  try {
    const id = req.params.id;
    const projectDir = path.join(PROJECTS_DIR, id);

    if (!fs.existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const zip = new AdmZip();
    zip.addLocalFolder(projectDir);

    // Exclude meta.json from the download (optional - keep it clean)
    // Actually keep it, it's useful

    const zipName = id + '.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="' + zipName + '"');
    const zipBuffer = zip.toBuffer();
    res.send(zipBuffer);
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to create ZIP' });
  }
});

// DELETE /api/project/:id - delete a project
router.delete('/:id', (req, res) => {
  try {
    const id = req.params.id;
    const projectDir = path.join(PROJECTS_DIR, id);

    if (!fs.existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project not found' });
    }

    fs.removeSync(projectDir);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Failed to delete project' });
  }
});

// Build a nested file tree from a directory
function buildFileTree(dirPath, baseDir) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const tree = [];

  for (const entry of entries) {
    if (entry.name === 'meta.json') continue;
    const fullPath = path.join(dirPath, entry.name);
    const relPath = path.relative(baseDir || dirPath, fullPath);

    if (entry.isDirectory()) {
      tree.push({
        name: entry.name,
        type: 'folder',
        path: relPath,
        children: buildFileTree(fullPath, baseDir || dirPath)
      });
    } else {
      const stat = fs.statSync(fullPath);
      tree.push({
        name: entry.name,
        type: 'file',
        path: relPath,
        size: stat.size
      });
    }
  }

  tree.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return tree;
}

module.exports = router;
