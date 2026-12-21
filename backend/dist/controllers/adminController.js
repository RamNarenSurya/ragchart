"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAdminStatistics = getAdminStatistics;
exports.getLoginLogs = getLoginLogs;
const index_js_1 = require("../db/index.js");
async function getAdminStatistics(req, res) {
    try {
        const totalDocs = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM documents`).get().count;
        const readyDocs = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM documents WHERE status = 'READY'`).get().count;
        const processingDocs = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM documents WHERE status = 'PROCESSING'`).get().count;
        const failedDocs = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM documents WHERE status = 'FAILED'`).get().count;
        const totalUsers = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM users`).get().count;
        const totalQueries = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM messages WHERE role = 'user'`).get().count;
        const totalChunks = index_js_1.db.prepare(`SELECT COUNT(*) as count FROM document_chunks`).get().count;
        const recentDocuments = index_js_1.db.prepare(`
      SELECT id, title, filename, fileType, fileSize, status, chunkCount, createdAt
      FROM documents
      ORDER BY createdAt DESC
      LIMIT 10
    `).all();
        res.json({
            statistics: {
                totalDocuments: totalDocs,
                readyDocuments: readyDocs,
                processingDocuments: processingDocs,
                failedDocuments: failedDocs,
                totalUsers,
                totalQueries,
                totalChunks,
            },
            recentDocuments,
        });
    }
    catch (err) {
        console.error('Admin statistics error:', err);
        res.status(500).json({ error: 'Failed to retrieve admin statistics.' });
    }
}
async function getLoginLogs(req, res) {
    try {
        const logs = index_js_1.db.prepare(`SELECT * FROM login_logs ORDER BY loginTime DESC`).all();
        res.json({ logs });
    }
    catch (err) {
        console.error('Get login logs error:', err);
        res.status(500).json({ error: 'Failed to retrieve login logs.' });
    }
}
