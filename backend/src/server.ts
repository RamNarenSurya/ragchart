import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { config } from './config/index.js';
import { initDatabase, db } from './db/index.js';
import { processDocumentTask } from './controllers/documentController.js';
import authRoutes from './routes/authRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const app = express();

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files statically
app.use('/uploads', express.static(config.uploadDir));

// Health check endpoint (Public)
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'RAG-Based College Chatbot API',
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', chatRoutes);
app.use('/api', documentRoutes);
app.use('/api', adminRoutes);

// Return JSON 404 for unknown API routes
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built React frontend when available (single-site production mode)
const frontendDocsCandidates = [
  path.resolve(process.cwd(), 'frontend', 'docs'),
  path.resolve(process.cwd(), '..', 'frontend', 'docs'),
];
const frontendDocsDir = frontendDocsCandidates.find((dir) =>
  fs.existsSync(path.join(dir, 'index.html'))
);

if (frontendDocsDir) {
  app.use(express.static(frontendDocsDir));
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(frontendDocsDir, 'index.html'));
  });
}

// Global error handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

function startServerOnPort(port: number) {
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`🚀 College RAG Chatbot Backend running at http://localhost:${port}`);
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      const nextPort = port + 1;
      console.warn(`Port ${port} is already in use. Retrying on ${nextPort}...`);
      startServerOnPort(nextPort);
      return;
    }

    console.error('❌ Failed to start backend server:', error);
    process.exit(1);
  });
}

async function repairMissingChunks() {
  const docs = db.prepare(`SELECT * FROM documents`).all() as any[];
  const uploadedFiles = fs.existsSync(config.uploadDir) ? fs.readdirSync(config.uploadDir) : [];

  for (const doc of docs) {
    if (doc.status !== 'READY' && doc.status !== 'PROCESSING') continue;
    const chunks = db.prepare(`SELECT id FROM document_chunks WHERE documentId = ?`).all(doc.id) as any[];
    if (chunks.length > 0) continue;

    const fallbackMatch = uploadedFiles.find(
      (f) => f === doc.filename || f.endsWith(`-${doc.filename}`)
    );

    const candidates = [
      doc.storagePath,
      path.join(config.uploadDir, path.basename(doc.storagePath || '')),
      fallbackMatch ? path.join(config.uploadDir, fallbackMatch) : '',
    ].filter(Boolean);

    const matchedFile = candidates.find((p) => fs.existsSync(p));
    if (matchedFile) {
      console.log(`🔧 Auto-repairing missing chunks for document: ${doc.title || doc.filename}`);
      await processDocumentTask(doc.id, matchedFile, doc.fileType, doc.filename);
    }
  }
}

async function startServer() {
  await initDatabase();
  await repairMissingChunks();
  startServerOnPort(config.port);
}

startServer().catch((error) => {
  console.error('❌ Backend startup failed:', error);
  process.exit(1);
});
