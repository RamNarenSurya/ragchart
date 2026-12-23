"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.storeDocumentChunks = storeDocumentChunks;
exports.deleteDocumentChunks = deleteDocumentChunks;
exports.searchSimilarChunks = searchSimilarChunks;
const index_js_1 = require("../../db/index.js");
const embeddingService_js_1 = require("../embeddings/embeddingService.js");
const index_js_2 = require("../../config/index.js");
const crypto_1 = require("crypto");
async function storeDocumentChunks(documentId, chunks) {
    const insertStmt = index_js_1.db.prepare(`
    INSERT INTO document_chunks (id, documentId, chunkIndex, pageNumber, content, embedding, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
    const now = new Date().toISOString();
    let count = 0;
    for (const chunk of chunks) {
        const chunkId = (0, crypto_1.randomUUID)();
        const embedding = await (0, embeddingService_js_1.generateEmbedding)(chunk.content);
        insertStmt.run(chunkId, documentId, chunk.chunkIndex, chunk.pageNumber, chunk.content, JSON.stringify(embedding), now);
        count++;
    }
    return count;
}
async function deleteDocumentChunks(documentId) {
    index_js_1.db.prepare(`DELETE FROM document_chunks WHERE documentId = ?`).run(documentId);
}
const ABBREVIATIONS = {
    lib: ['library', 'books', 'borrow', 'reading', 'timing', 'timings'],
    fee: ['fees', 'tuition', 'payment', 'dues', 'cost', 'charge', 'hostel'],
    fees: ['fee', 'tuition', 'payment', 'dues', 'cost', 'charge'],
    schol: ['scholarship', 'stipend', 'financial', 'concession', 'grant'],
    scholarship: ['schol', 'stipend', 'grant', 'financial', 'aid'],
    time: ['timings', 'timing', 'hours', 'schedule', 'open', 'close'],
    timings: ['time', 'timing', 'hours', 'schedule', 'open', 'close'],
    timing: ['time', 'timings', 'hours', 'schedule', 'open', 'close'],
    date: ['deadline', 'due', 'schedule', 'last date'],
    exam: ['examination', 'test', 'midterm', 'marks', 'hall ticket'],
    doc: ['document', 'certificate', 'verification', 'proof'],
    docs: ['documents', 'certificates', 'verification'],
    admin: ['admission', 'administration', 'office', 'contact'],
    dept: ['department', 'branch', 'course'],
    pass: ['passing', 'marks', 'grade', 'percentage', 'credit'],
    hostel: ['mess', 'room', 'accommodation', 'boarding', 'warden'],
};
function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function matchesTerm(content, term) {
    if (!term)
        return false;
    const escaped = escapeRegExp(term);
    const exactOrInflected = new RegExp(`\\b${escaped}(?:s|es|ed|ing|er|ers)?\\b`, 'i');
    if (exactOrInflected.test(content)) {
        return true;
    }
    if (term.endsWith('y') && term.length >= 4) {
        const stem = escapeRegExp(term.substring(0, term.length - 1));
        if (new RegExp(`\\b${stem}ies\\b`, 'i').test(content)) {
            return true;
        }
    }
    if (term.endsWith('s') && term.length >= 4) {
        const singular = escapeRegExp(term.substring(0, term.length - 1));
        if (new RegExp(`\\b${singular}(?:s|es)?\\b`, 'i').test(content)) {
            return true;
        }
    }
    return false;
}
async function searchSimilarChunks(query, topK = index_js_2.config.maxSearchResults, threshold = 0.20) {
    const cleanQuery = query.trim();
    const words = cleanQuery.toLowerCase().split(/[^a-z0-9]+/i).filter(Boolean);
    const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'who', 'what', 'when', 'where', 'how', 'why', 'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'to', 'from', 'up', 'down', 'of', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'this', 'that', 'these', 'those', 'am', 'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'and', 'but', 'if', 'or', 'because', 'as', 'until', 'while', 'tell', 'me', 'give', 'detail', 'details', 'info', 'information', 'know', 'summarize', 'summary', 'main', 'topic', 'topics', 'covered', 'cover', 'key', 'important', 'explain', 'explanation', 'overview', 'list', 'please', 'can', 'you', 'could', 'would', 'simple', 'simply', 'word', 'words', 'easy', 'easily', 'meaning', 'define', 'definition', 'example', 'examples', 'teach', 'understand', 'brief', 'short', 'problem', 'problems', 'question', 'questions', 'solve', 'solution', 'solutions']);
    const originalQueryTerms = Array.from(new Set(words.filter((w) => (w.length >= 2 || /^\d+$/.test(w)) && !stopWords.has(w))));
    // Dynamic threshold for short queries (1-4 words)
    const isShortQuery = words.length <= 4;
    const effectiveThreshold = isShortQuery ? 0.10 : threshold;
    // Build expanded search query to assist short/abbreviated questions
    let expandedTerms = [...words];
    for (const w of words) {
        if (ABBREVIATIONS[w]) {
            expandedTerms.push(...ABBREVIATIONS[w]);
        }
    }
    const expandedQuery = Array.from(new Set(expandedTerms)).join(' ');
    // Generate embedding using expanded context if short
    const searchQuery = isShortQuery && expandedQuery ? `${cleanQuery} (${expandedQuery})` : cleanQuery;
    const queryEmbedding = await (0, embeddingService_js_1.generateEmbedding)(searchQuery);
    // Retrieve chunks from READY documents
    const rows = index_js_1.db.prepare(`
    SELECT 
      dc.id as chunkId,
      dc.documentId,
      d.filename as documentName,
      dc.pageNumber,
      dc.chunkIndex,
      dc.content,
      dc.embedding
    FROM document_chunks dc
    JOIN documents d ON dc.documentId = d.id
    WHERE d.status = 'READY'
  `).all();
    if (rows.length === 0) {
        return [];
    }
    const allMatchTerms = Array.from(new Set(expandedTerms.filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !stopWords.has(t))));
    const isOverviewQuery = /\b(summarize|summary|main\s+topics|topics\s+covered|overview|key\s+information)\b/i.test(cleanQuery);
    const results = [];
    for (const row of rows) {
        const chunkEmbedding = Array.isArray(row.embedding)
            ? row.embedding
            : typeof row.embedding === 'string'
                ? JSON.parse(row.embedding)
                : [];
        const cosScore = (0, embeddingService_js_1.cosineSimilarity)(queryEmbedding, chunkEmbedding);
        const docMetaLower = `${row.documentTitle || ''} ${row.documentName || ''}`.toLowerCase();
        const contentLower = row.content.toLowerCase();
        const searchableLower = `${contentLower}\n${docMetaLower}`;
        // Keyword hits against original query terms using word boundaries
        let originalHits = 0;
        for (const term of originalQueryTerms) {
            if (matchesTerm(searchableLower, term)) {
                originalHits++;
            }
        }
        // Keyword hits against all expanded terms using word boundaries
        let expandedHits = 0;
        for (const term of allMatchTerms) {
            if (matchesTerm(searchableLower, term)) {
                expandedHits++;
            }
        }
        const keywordDenom = Math.max(1, originalQueryTerms.length);
        const keywordRatio = Math.min(1.0, (originalHits + Math.min(expandedHits, 2) * 0.2) / keywordDenom);
        let finalScore = cosScore;
        if (originalQueryTerms.length > 0 || allMatchTerms.length > 0) {
            finalScore = cosScore * 0.4 + keywordRatio * 0.6;
        }
        if (isOverviewQuery && row.chunkIndex <= 3 && originalHits > 0) {
            finalScore = Math.max(finalScore, 0.75 - row.chunkIndex * 0.05);
        }
        if (originalQueryTerms.length > 0 && originalHits === 0 && expandedHits === 0) {
            continue;
        }
        const hasStrongKeywordMatch = (isShortQuery && originalHits >= 1) ||
            (originalQueryTerms.length > 0 && originalHits / originalQueryTerms.length >= 0.4);
        if (finalScore >= effectiveThreshold || hasStrongKeywordMatch || (expandedHits > 0 && cosScore >= 0.2)) {
            results.push({
                chunkId: row.chunkId,
                documentId: row.documentId,
                documentName: row.documentName,
                pageNumber: row.pageNumber,
                chunkIndex: row.chunkIndex,
                content: row.content,
                similarityScore: Math.min(Math.max(Math.round(finalScore * 100) / 100, 0.15), 0.99),
            });
        }
    }
    // Exact Day X / Module X / Unit X / Rule X pattern boost
    const dayMatch = cleanQuery.match(/\b(day|module|unit|section|rule|part)\s*(\d+)\b/i);
    if (dayMatch) {
        const sectionRegex = new RegExp(`\\b${dayMatch[1]}\\s*${dayMatch[2]}\\b`, 'i');
        for (const res of results) {
            if (sectionRegex.test(res.content)) {
                res.similarityScore = Math.min(res.similarityScore + 0.60, 0.99);
            }
        }
    }
    // LeetCode / Practice problem query boost
    if (/leetcode|practice|problem/i.test(cleanQuery)) {
        for (const res of results) {
            if (/leetcode/i.test(res.content) || /practice problem/i.test(res.content)) {
                res.similarityScore = Math.min(res.similarityScore + 0.50, 0.99);
            }
        }
    }
    // Sort descending by score
    results.sort((a, b) => b.similarityScore - a.similarityScore);
    return results.slice(0, topK);
}
