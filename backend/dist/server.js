"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const index_js_1 = require("./config/index.js");
const index_js_2 = require("./db/index.js");
const documentController_js_1 = require("./controllers/documentController.js");
const authRoutes_js_1 = __importDefault(require("./routes/authRoutes.js"));
const chatRoutes_js_1 = __importDefault(require("./routes/chatRoutes.js"));
const documentRoutes_js_1 = __importDefault(require("./routes/documentRoutes.js"));
const adminRoutes_js_1 = __importDefault(require("./routes/adminRoutes.js"));
const app = (0, express_1.default)();
// Enable CORS and JSON parsing
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
// Serve uploaded files statically
app.use('/uploads', express_1.default.static(index_js_1.config.uploadDir));
// Health check endpoint (Public)
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        service: 'RAG-Based College Chatbot API',
    });
});
// API Routes
app.use('/api/auth', authRoutes_js_1.default);
app.use('/api', chatRoutes_js_1.default);
app.use('/api', documentRoutes_js_1.default);
app.use('/api', adminRoutes_js_1.default);
// Return JSON 404 for unknown API routes
app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
});
// Serve built React frontend when available (single-site production mode)
const frontendDocsCandidates = [
    path_1.default.resolve(process.cwd(), 'frontend', 'docs'),
    path_1.default.resolve(process.cwd(), '..', 'frontend', 'docs'),
];
const frontendDocsDir = frontendDocsCandidates.find((dir) => fs_1.default.existsSync(path_1.default.join(dir, 'index.html')));
if (frontendDocsDir) {
    app.use(express_1.default.static(frontendDocsDir));
    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
            return next();
        }
        res.sendFile(path_1.default.join(frontendDocsDir, 'index.html'));
    });
}
// Global error handler
app.use((err, req, res, next) => {
    console.error('Unhandled server error:', err);
    res.status(err.status || 500).json({
        error: err.message || 'Internal server error',
    });
});
function startServerOnPort(port) {
    const server = app.listen(port, '0.0.0.0', () => {
        console.log(`🚀 College RAG Chatbot Backend running at http://localhost:${port}`);
    });
    server.on('error', (error) => {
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
    const docs = index_js_2.db.prepare(`SELECT * FROM documents`).all();
    const uploadedFiles = fs_1.default.existsSync(index_js_1.config.uploadDir) ? fs_1.default.readdirSync(index_js_1.config.uploadDir) : [];
    for (const doc of docs) {
        if (doc.status !== 'READY' && doc.status !== 'PROCESSING')
            continue;
        const chunks = index_js_2.db.prepare(`SELECT id FROM document_chunks WHERE documentId = ?`).all(doc.id);
        if (chunks.length > 0)
            continue;
        const fallbackMatch = uploadedFiles.find((f) => f === doc.filename || f.endsWith(`-${doc.filename}`));
        const candidates = [
            doc.storagePath,
            path_1.default.join(index_js_1.config.uploadDir, path_1.default.basename(doc.storagePath || '')),
            fallbackMatch ? path_1.default.join(index_js_1.config.uploadDir, fallbackMatch) : '',
        ].filter(Boolean);
        const matchedFile = candidates.find((p) => fs_1.default.existsSync(p));
        if (matchedFile) {
            console.log(`🔧 Auto-repairing missing chunks for document: ${doc.title || doc.filename}`);
            await (0, documentController_js_1.processDocumentTask)(doc.id, matchedFile, doc.fileType, doc.filename);
        }
    }
}
async function startServer() {
    await (0, index_js_2.initDatabase)();
    await repairMissingChunks();
    startServerOnPort(index_js_1.config.port);
}
startServer().catch((error) => {
    console.error('❌ Backend startup failed:', error);
    process.exit(1);
});
