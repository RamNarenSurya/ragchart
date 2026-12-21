"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadDocument = uploadDocument;
exports.processDocumentTask = processDocumentTask;
exports.listDocuments = listDocuments;
exports.getDocumentById = getDocumentById;
exports.reprocessDocument = reprocessDocument;
exports.deleteDocument = deleteDocument;
const crypto_1 = require("crypto");
const fs_1 = __importDefault(require("fs"));
const index_js_1 = require("../db/index.js");
const extractor_js_1 = require("../services/document/extractor.js");
const chunker_js_1 = require("../services/document/chunker.js");
const vectorStore_js_1 = require("../services/vector/vectorStore.js");
async function uploadDocument(req, res) {
    try {
        if (!req.file) {
            res.status(400).json({ error: 'No document file uploaded.' });
            return;
        }
        const { title } = req.body;
        const file = req.file;
        const documentId = (0, crypto_1.randomUUID)();
        const docTitle = title || file.originalname;
        const now = new Date().toISOString();
        index_js_1.db.prepare(`
      INSERT INTO documents (id, title, filename, fileType, fileSize, storagePath, uploadedBy, status, chunkCount, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(documentId, docTitle, file.originalname, file.mimetype, file.size, file.path, req.user.id, 'PROCESSING', 0, now, now);
        // Process document in background to prevent blocking HTTP response
        processDocumentTask(documentId, file.path, file.mimetype, file.originalname).catch((err) => {
            console.error(`Error processing document ${documentId}:`, err);
        });
        res.status(202).json({
            message: 'Document uploaded successfully and is now processing.',
            document: {
                id: documentId,
                title: docTitle,
                filename: file.originalname,
                status: 'PROCESSING',
                createdAt: now,
            },
        });
    }
    catch (err) {
        console.error('Upload document error:', err);
        res.status(500).json({ error: 'Failed to upload document.' });
    }
}
async function processDocumentTask(documentId, filePath, mimeType, filename) {
    const now = new Date().toISOString();
    try {
        console.log(`⏳ Starting document processing for: ${filename} (ID: ${documentId})`);
        // 1. Extract text
        const extraction = await (0, extractor_js_1.extractTextFromFile)(filePath, mimeType, filename);
        // 2. Chunk text
        const chunks = (0, chunker_js_1.chunkDocumentPages)(extraction.pages);
        // 3. Clear existing chunks if any
        await (0, vectorStore_js_1.deleteDocumentChunks)(documentId);
        // 4. Store chunks & embeddings
        const storedCount = await (0, vectorStore_js_1.storeDocumentChunks)(documentId, chunks);
        // 5. Update document status
        index_js_1.db.prepare(`
      UPDATE documents 
      SET status = 'READY', chunkCount = ?, updatedAt = ?
      WHERE id = ?
    `).run(storedCount, now, documentId);
        console.log(`✅ Document processing READY: ${filename} (${storedCount} chunks)`);
    }
    catch (err) {
        console.error(`❌ Document processing FAILED for ${filename}:`, err);
        index_js_1.db.prepare(`
      UPDATE documents 
      SET status = 'FAILED', updatedAt = ?
      WHERE id = ?
    `).run(now, documentId);
    }
}
async function listDocuments(req, res) {
    try {
        const documents = index_js_1.db.prepare(`
      SELECT d.*, u.name as uploadedByName 
      FROM documents d
      LEFT JOIN users u ON d.uploadedBy = u.id
      ORDER BY d.createdAt DESC
    `).all();
        res.json({ documents });
    }
    catch (err) {
        console.error('List documents error:', err);
        res.status(500).json({ error: 'Failed to list documents.' });
    }
}
async function getDocumentById(req, res) {
    try {
        const document = index_js_1.db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
        if (!document) {
            res.status(404).json({ error: 'Document not found.' });
            return;
        }
        const chunks = index_js_1.db.prepare(`
      SELECT id, chunkIndex, pageNumber, content, createdAt 
      FROM document_chunks 
      WHERE documentId = ? 
      ORDER BY chunkIndex ASC
    `).all(req.params.id);
        res.json({ document, chunks });
    }
    catch (err) {
        console.error('Get document error:', err);
        res.status(500).json({ error: 'Failed to get document.' });
    }
}
async function reprocessDocument(req, res) {
    try {
        const doc = index_js_1.db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
        if (!doc) {
            res.status(404).json({ error: 'Document not found.' });
            return;
        }
        index_js_1.db.prepare(`UPDATE documents SET status = 'PROCESSING', updatedAt = ? WHERE id = ?`)
            .run(new Date().toISOString(), doc.id);
        processDocumentTask(doc.id, doc.storagePath, doc.fileType, doc.filename).catch((err) => {
            console.error(`Error reprocessing document ${doc.id}:`, err);
        });
        res.json({ message: 'Document reprocessing initiated.', documentId: doc.id });
    }
    catch (err) {
        console.error('Reprocess document error:', err);
        res.status(500).json({ error: 'Failed to reprocess document.' });
    }
}
async function deleteDocument(req, res) {
    try {
        const doc = index_js_1.db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
        if (!doc) {
            res.status(404).json({ error: 'Document not found.' });
            return;
        }
        // Delete chunks from vector database
        await (0, vectorStore_js_1.deleteDocumentChunks)(doc.id);
        // Delete file from disk if exists
        if (fs_1.default.existsSync(doc.storagePath)) {
            try {
                fs_1.default.unlinkSync(doc.storagePath);
            }
            catch (e) {
                console.warn('Could not delete file from storage:', e);
            }
        }
        // Delete document row
        index_js_1.db.prepare(`DELETE FROM documents WHERE id = ?`).run(doc.id);
        res.json({ message: 'Document and its vector chunks deleted successfully.' });
    }
    catch (err) {
        console.error('Delete document error:', err);
        res.status(500).json({ error: 'Failed to delete document.' });
    }
}
