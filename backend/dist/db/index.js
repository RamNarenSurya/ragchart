"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.db = void 0;
exports.flushDatabase = flushDatabase;
exports.findUserByEmailAsync = findUserByEmailAsync;
exports.initDatabase = initDatabase;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const index_js_1 = require("../config/index.js");
const postgres_js_1 = require("./postgres.js");
function getDbFilePath() {
    const rawFileName = 'college_rag.json';
    const rootCandidate = path_1.default.resolve(process.cwd(), rawFileName);
    const parentCandidate = path_1.default.resolve(process.cwd(), '..', rawFileName);
    if (path_1.default.basename(process.cwd()).toLowerCase() === 'backend' && fs_1.default.existsSync(parentCandidate)) {
        return parentCandidate;
    }
    if (fs_1.default.existsSync(rootCandidate)) {
        return rootCandidate;
    }
    if (fs_1.default.existsSync(parentCandidate)) {
        return parentCandidate;
    }
    return path_1.default.resolve(index_js_1.config.dbPath.endsWith('.db') ? index_js_1.config.dbPath.replace('.db', '.json') : index_js_1.config.dbPath);
}
let dbFilePath = getDbFilePath();
const pendingPgQueries = new Set();
let pgWriteChain = Promise.resolve();
function trackPgQuery(promise) {
    pendingPgQueries.add(promise);
    promise.finally(() => pendingPgQueries.delete(promise));
}
function enqueuePgWrite(label, task) {
    const next = pgWriteChain.then(async () => {
        try {
            await task();
        }
        catch (err) {
            console.error(`PostgreSQL ${label} error:`, err);
        }
    });
    pgWriteChain = next;
    trackPgQuery(next);
}
async function flushDatabase() {
    await pgWriteChain;
    if (pendingPgQueries.size > 0) {
        await Promise.allSettled(Array.from(pendingPgQueries));
    }
}
async function findUserByEmailAsync(email) {
    const normalized = String(email || '').toLowerCase().trim();
    if (!normalized)
        return undefined;
    let user = dbData.users.find((u) => String(u.email || '').toLowerCase().trim() === normalized);
    if (user)
        return user;
    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
        try {
            const res = await postgres_js_1.pgPool.query('SELECT id, name, email, "passwordHash", role, "createdAt", "updatedAt" FROM users WHERE LOWER(TRIM(email)) = $1 LIMIT 1', [normalized]);
            if (res.rows.length > 0) {
                user = res.rows[0];
                dbData.users.push(user);
                return user;
            }
        }
        catch (err) {
            console.error('PostgreSQL findUserByEmail error:', err);
        }
    }
    return undefined;
}
let dbData = {
    users: [],
    documents: [],
    document_chunks: [],
    conversations: [],
    messages: [],
    message_sources: [],
    login_logs: [],
};
function loadDb() {
    const dir = path_1.default.dirname(dbFilePath);
    if (!fs_1.default.existsSync(dir)) {
        fs_1.default.mkdirSync(dir, { recursive: true });
    }
    if (fs_1.default.existsSync(dbFilePath)) {
        try {
            const fileContent = fs_1.default.readFileSync(dbFilePath, 'utf-8');
            dbData = JSON.parse(fileContent);
        }
        catch (e) {
            console.warn('⚠️ Could not parse existing JSON database, resetting file:', e);
            saveDb();
        }
    }
    else {
        saveDb();
    }
}
function saveDb() {
    fs_1.default.writeFileSync(dbFilePath, JSON.stringify(dbData, null, 2), 'utf-8');
}
async function initDatabase() {
    const pgConnected = await (0, postgres_js_1.initPostgres)();
    if (pgConnected && postgres_js_1.pgPool) {
        try {
            const usersRes = await postgres_js_1.pgPool.query('SELECT * FROM users');
            const docsRes = await postgres_js_1.pgPool.query('SELECT * FROM documents');
            const chunksRes = await postgres_js_1.pgPool.query('SELECT * FROM document_chunks');
            const convsRes = await postgres_js_1.pgPool.query('SELECT * FROM conversations');
            const msgsRes = await postgres_js_1.pgPool.query('SELECT * FROM messages');
            const sourcesRes = await postgres_js_1.pgPool.query('SELECT * FROM message_sources');
            const logsRes = await postgres_js_1.pgPool.query('SELECT * FROM login_logs');
            dbData = {
                users: usersRes.rows,
                documents: docsRes.rows,
                document_chunks: chunksRes.rows.map((row) => ({
                    ...row,
                    embedding: typeof row.embedding === 'string' && row.embedding.startsWith('[') ? JSON.parse(row.embedding) : row.embedding,
                })),
                conversations: convsRes.rows,
                messages: msgsRes.rows,
                message_sources: sourcesRes.rows,
                login_logs: logsRes.rows,
            };
            console.log('⚡ Loaded database records from PostgreSQL into active runtime memory.');
            return;
        }
        catch (err) {
            console.warn('⚠️ Error loading state from PostgreSQL, falling back to JSON file:', err);
        }
    }
    loadDb();
    console.log('⚡ File-backed JSON Database initialized successfully at:', dbFilePath);
}
exports.db = {
    pragma: (str) => { },
    exec: (sql) => {
        loadDb();
    },
    prepare: (sql) => {
        const cleanSql = sql.replace(/\s+/g, ' ').trim();
        return {
            run: (...params) => {
                let changes = 0;
                if (cleanSql.startsWith('INSERT INTO users')) {
                    const [id, name, email, passwordHash, role, createdAt, updatedAt] = params;
                    dbData.users.push({ id, name, email, passwordHash, role, createdAt, updatedAt });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert user', () => pool.query('INSERT INTO users (id, name, email, "passwordHash", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                else if (cleanSql.startsWith('UPDATE users SET passwordHash = ? WHERE id = ?')) {
                    const [passwordHash, id] = params;
                    const user = dbData.users.find((u) => u.id === id);
                    if (user) {
                        user.passwordHash = passwordHash;
                        user.updatedAt = new Date().toISOString();
                        changes = 1;
                    }
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('update user password', () => pool.query('UPDATE users SET "passwordHash" = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $2', [
                            passwordHash,
                            id,
                        ]));
                    }
                }
                else if (cleanSql.startsWith('INSERT INTO documents')) {
                    const [id, title, filename, fileType, fileSize, storagePath, uploadedBy, status, chunkCount, createdAt, updatedAt] = params;
                    dbData.documents.push({ id, title, filename, fileType, fileSize, storagePath, uploadedBy, status, chunkCount, createdAt, updatedAt });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert document', () => pool.query('INSERT INTO documents (id, title, filename, "fileType", "fileSize", "storagePath", "uploadedBy", status, "chunkCount", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                else if (cleanSql.includes('UPDATE documents')) {
                    const docId = params[params.length - 1];
                    const doc = dbData.documents.find((d) => d.id === docId);
                    if (doc) {
                        if (cleanSql.includes("status = 'READY'")) {
                            doc.status = 'READY';
                        }
                        else if (cleanSql.includes("status = 'FAILED'")) {
                            doc.status = 'FAILED';
                        }
                        else if (cleanSql.includes("status = 'PROCESSING'")) {
                            doc.status = 'PROCESSING';
                        }
                        else if (cleanSql.includes("status = ?") && typeof params[0] === 'string') {
                            doc.status = params[0];
                        }
                        if (params.length >= 3 && typeof params[0] === 'number') {
                            doc.chunkCount = params[0];
                        }
                        else if (params.length >= 3 && typeof params[1] === 'number') {
                            doc.chunkCount = params[1];
                        }
                        doc.updatedAt = new Date().toISOString();
                        changes = 1;
                    }
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool && doc) {
                        const pool = postgres_js_1.pgPool;
                        const statusVal = doc.status;
                        const chunkCountVal = doc.chunkCount;
                        enqueuePgWrite('update document', () => pool.query('UPDATE documents SET status = $1, "chunkCount" = $2, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $3', [
                            statusVal,
                            chunkCountVal,
                            docId,
                        ]));
                    }
                }
                else if (cleanSql.startsWith('DELETE FROM documents WHERE id = ?')) {
                    const [id] = params;
                    const initialLen = dbData.documents.length;
                    dbData.documents = dbData.documents.filter((d) => d.id !== id);
                    dbData.document_chunks = dbData.document_chunks.filter((c) => c.documentId !== id);
                    changes = initialLen - dbData.documents.length;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('delete document', () => pool.query('DELETE FROM documents WHERE id = $1', [id]));
                    }
                }
                else if (cleanSql.startsWith('INSERT INTO document_chunks')) {
                    const [id, documentId, chunkIndex, pageNumber, content, embedding, createdAt] = params;
                    dbData.document_chunks.push({ id, documentId, chunkIndex, pageNumber, content, embedding, createdAt });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        const embeddingStr = typeof embedding === 'string' ? embedding : JSON.stringify(embedding);
                        enqueuePgWrite('insert chunk', () => pool.query('INSERT INTO document_chunks (id, "documentId", "chunkIndex", "pageNumber", content, embedding, "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING', [id, documentId, chunkIndex, pageNumber, content, embeddingStr, createdAt]));
                    }
                }
                else if (cleanSql.startsWith('DELETE FROM document_chunks WHERE documentId = ?')) {
                    const [documentId] = params;
                    dbData.document_chunks = dbData.document_chunks.filter((c) => c.documentId !== documentId);
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('delete chunks', () => pool.query('DELETE FROM document_chunks WHERE "documentId" = $1', [documentId]));
                    }
                }
                else if (cleanSql.startsWith('INSERT INTO conversations')) {
                    const [id, userId, title, createdAt, updatedAt] = params;
                    dbData.conversations.push({ id, userId, title, createdAt, updatedAt });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert conversation', () => pool.query('INSERT INTO conversations (id, "userId", title, "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                else if (cleanSql.startsWith('UPDATE conversations SET updatedAt = ? WHERE id = ?')) {
                    const [updatedAt, id] = params;
                    const conv = dbData.conversations.find((c) => c.id === id);
                    if (conv) {
                        conv.updatedAt = updatedAt;
                        changes = 1;
                    }
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('update conversation', () => pool.query('UPDATE conversations SET "updatedAt" = $1 WHERE id = $2', [updatedAt, id]));
                    }
                }
                else if (cleanSql.startsWith('DELETE FROM conversations WHERE id = ?')) {
                    const [id, userId] = params;
                    const initialLen = dbData.conversations.length;
                    const deletedConvIds = new Set(dbData.conversations
                        .filter((c) => c.id === id && (!userId || c.userId === userId))
                        .map((c) => c.id));
                    dbData.conversations = dbData.conversations.filter((c) => !deletedConvIds.has(c.id));
                    const deletedCount = initialLen - dbData.conversations.length;
                    if (deletedCount > 0) {
                        const deletedMsgIds = new Set(dbData.messages.filter((m) => deletedConvIds.has(m.conversationId)).map((m) => m.id));
                        dbData.messages = dbData.messages.filter((m) => !deletedConvIds.has(m.conversationId));
                        dbData.message_sources = dbData.message_sources.filter((ms) => !deletedMsgIds.has(ms.messageId));
                        if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                            const pool = postgres_js_1.pgPool;
                            enqueuePgWrite('delete conversation', () => pool.query('DELETE FROM conversations WHERE id = $1', [id]));
                        }
                    }
                    changes = deletedCount;
                }
                else if (cleanSql.startsWith('INSERT INTO messages')) {
                    const [id, conversationId, role, content, createdAt] = params;
                    dbData.messages.push({ id, conversationId, role, content, createdAt });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert message', () => pool.query('INSERT INTO messages (id, "conversationId", role, content, "createdAt") VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                else if (cleanSql.startsWith('INSERT INTO message_sources')) {
                    const [id, messageId, documentId, chunkId, documentName, pageNumber, similarityScore] = params;
                    dbData.message_sources.push({ id, messageId, documentId, chunkId, documentName, pageNumber, similarityScore });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert message source', () => pool.query('INSERT INTO message_sources (id, "messageId", "documentId", "chunkId", "documentName", "pageNumber", "similarityScore") VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                else if (cleanSql.startsWith('INSERT INTO login_logs')) {
                    const [id, userId, userName, userEmail, userRole, ipAddress, loginTime] = params;
                    if (!dbData.login_logs)
                        dbData.login_logs = [];
                    dbData.login_logs.push({ id, userId, userName, userEmail, userRole, ipAddress, loginTime });
                    changes = 1;
                    if (postgres_js_1.isPostgresActive && postgres_js_1.pgPool) {
                        const pool = postgres_js_1.pgPool;
                        enqueuePgWrite('insert login log', () => pool.query('INSERT INTO login_logs (id, "userId", "userName", "userEmail", "userRole", "ipAddress", "loginTime") VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING', params));
                    }
                }
                saveDb();
                return { changes };
            },
            get: (...params) => {
                if (cleanSql.includes('FROM users WHERE email = ?')) {
                    const [email] = params;
                    const normalized = String(email || '').toLowerCase().trim();
                    return dbData.users.find((u) => String(u.email || '').toLowerCase().trim() === normalized) || undefined;
                }
                if (cleanSql.includes('FROM documents WHERE id = ?')) {
                    const [id] = params;
                    return dbData.documents.find((d) => d.id === id) || undefined;
                }
                if (cleanSql.includes('FROM conversations WHERE id = ?')) {
                    const [id, userId] = params;
                    return dbData.conversations.find((c) => c.id === id && (!userId || c.userId === userId)) || undefined;
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM documents WHERE status = \'READY\'')) {
                    return { count: dbData.documents.filter((d) => d.status === 'READY').length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM documents WHERE status = \'PROCESSING\'')) {
                    return { count: dbData.documents.filter((d) => d.status === 'PROCESSING').length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM documents WHERE status = \'FAILED\'')) {
                    return { count: dbData.documents.filter((d) => d.status === 'FAILED').length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM documents')) {
                    return { count: dbData.documents.length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM users')) {
                    return { count: dbData.users.length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM messages WHERE role = \'user\'')) {
                    return { count: dbData.messages.filter((m) => m.role === 'user').length };
                }
                if (cleanSql.includes('SELECT COUNT(*) as count FROM document_chunks')) {
                    return { count: dbData.document_chunks.length };
                }
                return undefined;
            },
            all: (...params) => {
                if (cleanSql.includes('FROM users')) {
                    return [...dbData.users];
                }
                if (cleanSql.includes('FROM documents d') || cleanSql.includes('FROM documents')) {
                    const docs = [...dbData.documents].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                    if (cleanSql.includes('LIMIT 10')) {
                        return docs.slice(0, 10);
                    }
                    return docs.map((d) => {
                        const user = dbData.users.find((u) => u.id === d.uploadedBy);
                        return { ...d, uploadedByName: user ? user.name : 'Admin' };
                    });
                }
                if (cleanSql.includes('FROM document_chunks dc')) {
                    return dbData.document_chunks
                        .filter((dc) => {
                        const doc = dbData.documents.find((d) => d.id === dc.documentId);
                        return doc && doc.status === 'READY';
                    })
                        .map((dc) => {
                        const doc = dbData.documents.find((d) => d.id === dc.documentId);
                        return {
                            chunkId: dc.id,
                            documentId: dc.documentId,
                            documentName: doc ? doc.filename : 'Document',
                            documentTitle: doc ? doc.title : '',
                            pageNumber: dc.pageNumber,
                            chunkIndex: dc.chunkIndex,
                            content: dc.content,
                            embedding: dc.embedding,
                        };
                    });
                }
                if (cleanSql.includes('FROM document_chunks WHERE documentId = ?')) {
                    const [docId] = params;
                    return dbData.document_chunks
                        .filter((dc) => dc.documentId === docId)
                        .sort((a, b) => a.chunkIndex - b.chunkIndex);
                }
                if (cleanSql.includes('FROM conversations c WHERE c.userId = ?')) {
                    const [userId] = params;
                    return dbData.conversations
                        .filter((c) => c.userId === userId)
                        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
                        .map((c) => {
                        const msgs = dbData.messages
                            .filter((m) => m.conversationId === c.id)
                            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                        return {
                            ...c,
                            lastMessage: msgs.length > 0 ? msgs[0].content : '',
                        };
                    });
                }
                if (cleanSql.includes('FROM messages WHERE conversationId = ?')) {
                    const [convId, userMsgId] = params;
                    return dbData.messages
                        .filter((m) => m.conversationId === convId && (!userMsgId || m.id !== userMsgId))
                        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
                }
                if (cleanSql.includes('FROM message_sources WHERE messageId IN')) {
                    const messageIds = params;
                    return dbData.message_sources.filter((ms) => messageIds.includes(ms.messageId));
                }
                if (cleanSql.includes('FROM login_logs')) {
                    if (!dbData.login_logs)
                        dbData.login_logs = [];
                    return [...dbData.login_logs].sort((a, b) => new Date(b.loginTime).getTime() - new Date(a.loginTime).getTime());
                }
                return [];
            },
        };
    },
};
