"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendMessage = sendMessage;
exports.getConversations = getConversations;
exports.createConversation = createConversation;
exports.getConversationById = getConversationById;
exports.deleteConversation = deleteConversation;
const crypto_1 = require("crypto");
const index_js_1 = require("../db/index.js");
const vectorStore_js_1 = require("../services/vector/vectorStore.js");
const llmService_js_1 = require("../services/llm/llmService.js");
async function sendMessage(req, res) {
    try {
        const { conversationId, message } = req.body;
        const userId = req.user.id;
        if (!message || !message.trim()) {
            res.status(400).json({ error: 'Message content is required.' });
            return;
        }
        const now = new Date().toISOString();
        let currentConvId = conversationId;
        // Create conversation if not provided
        if (!currentConvId) {
            currentConvId = (0, crypto_1.randomUUID)();
            const title = message.trim().slice(0, 40) + (message.length > 40 ? '...' : '');
            index_js_1.db.prepare(`
        INSERT INTO conversations (id, userId, title, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?)
      `).run(currentConvId, userId, title, now, now);
        }
        else {
            // Verify user owns conversation
            const conv = index_js_1.db.prepare(`SELECT * FROM conversations WHERE id = ? AND userId = ?`).get(currentConvId, userId);
            if (!conv) {
                res.status(404).json({ error: 'Conversation not found.' });
                return;
            }
            index_js_1.db.prepare(`UPDATE conversations SET updatedAt = ? WHERE id = ?`).run(now, currentConvId);
        }
        // 1. Store user message
        const userMsgId = (0, crypto_1.randomUUID)();
        index_js_1.db.prepare(`
      INSERT INTO messages (id, conversationId, role, content, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(userMsgId, currentConvId, 'user', message.trim(), now);
        // 2. Fetch conversation history for multi-turn context
        const historyRows = index_js_1.db.prepare(`
      SELECT role, content FROM messages 
      WHERE conversationId = ? AND id != ?
      ORDER BY createdAt ASC LIMIT 10
    `).all(currentConvId, userMsgId);
        // 3. Vector Similarity Search (with follow-up context fallback for short conversational queries)
        let retrievedChunks = await (0, vectorStore_js_1.searchSimilarChunks)(message.trim());
        if (retrievedChunks.length === 0 && historyRows.length > 0 && message.trim().split(/\s+/).length <= 8) {
            const lastUserMsg = [...historyRows].reverse().find((m) => m.role === 'user');
            if (lastUserMsg?.content) {
                retrievedChunks = await (0, vectorStore_js_1.searchSimilarChunks)(`${lastUserMsg.content} ${message.trim()}`);
            }
        }
        // 4. Generate grounded LLM response
        const groundedResult = await (0, llmService_js_1.generateGroundedAnswer)(message.trim(), retrievedChunks, historyRows);
        // 5. Store assistant message
        const assistantMsgId = (0, crypto_1.randomUUID)();
        const assistantTime = new Date().toISOString();
        index_js_1.db.prepare(`
      INSERT INTO messages (id, conversationId, role, content, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(assistantMsgId, currentConvId, 'assistant', groundedResult.answer, assistantTime);
        // 6. Store message sources
        const insertSourceStmt = index_js_1.db.prepare(`
      INSERT INTO message_sources (id, messageId, documentId, chunkId, documentName, pageNumber, similarityScore)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
        groundedResult.sources.forEach((source) => {
            insertSourceStmt.run((0, crypto_1.randomUUID)(), assistantMsgId, source.documentId, `chunk_${source.documentId}`, source.documentName, source.pageNumber, source.similarityScore);
        });
        res.json({
            conversationId: currentConvId,
            userMessage: {
                id: userMsgId,
                role: 'user',
                content: message.trim(),
                createdAt: now,
            },
            assistantMessage: {
                id: assistantMsgId,
                role: 'assistant',
                content: groundedResult.answer,
                createdAt: assistantTime,
                sources: groundedResult.sources,
            },
        });
    }
    catch (err) {
        console.error('Send message error:', err);
        res.status(500).json({ error: 'Failed to process chat message.' });
    }
}
async function getConversations(req, res) {
    try {
        const userId = req.user.id;
        const conversations = index_js_1.db.prepare(`
      SELECT c.*, 
             (SELECT content FROM messages WHERE conversationId = c.id ORDER BY createdAt DESC LIMIT 1) as lastMessage
      FROM conversations c
      WHERE c.userId = ?
      ORDER BY c.updatedAt DESC
    `).all(userId);
        res.json({ conversations });
    }
    catch (err) {
        console.error('Get conversations error:', err);
        res.status(500).json({ error: 'Failed to retrieve conversations.' });
    }
}
async function createConversation(req, res) {
    try {
        const userId = req.user.id;
        const { title } = req.body;
        const convId = (0, crypto_1.randomUUID)();
        const now = new Date().toISOString();
        index_js_1.db.prepare(`
      INSERT INTO conversations (id, userId, title, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?)
    `).run(convId, userId, title || 'New Conversation', now, now);
        res.status(201).json({
            conversation: {
                id: convId,
                userId,
                title: title || 'New Conversation',
                createdAt: now,
                updatedAt: now,
            },
        });
    }
    catch (err) {
        console.error('Create conversation error:', err);
        res.status(500).json({ error: 'Failed to create conversation.' });
    }
}
async function getConversationById(req, res) {
    try {
        const userId = req.user.id;
        const convId = req.params.id;
        const conversation = index_js_1.db.prepare(`
      SELECT * FROM conversations WHERE id = ? AND userId = ?
    `).get(convId, userId);
        if (!conversation) {
            res.status(404).json({ error: 'Conversation not found.' });
            return;
        }
        const messages = index_js_1.db.prepare(`
      SELECT * FROM messages WHERE conversationId = ? ORDER BY createdAt ASC
    `).all(convId);
        // Fetch sources for assistant messages
        const messageIds = messages.filter((m) => m.role === 'assistant').map((m) => m.id);
        const sourcesMap = {};
        if (messageIds.length > 0) {
            const placeholders = messageIds.map(() => '?').join(',');
            const sourcesRows = index_js_1.db.prepare(`
        SELECT * FROM message_sources WHERE messageId IN (${placeholders})
      `).all(...messageIds);
            sourcesRows.forEach((s) => {
                if (!sourcesMap[s.messageId]) {
                    sourcesMap[s.messageId] = [];
                }
                sourcesMap[s.messageId].push({
                    documentId: s.documentId,
                    documentName: s.documentName,
                    pageNumber: s.pageNumber,
                    similarityScore: s.similarityScore,
                });
            });
        }
        const formattedMessages = messages.map((m) => ({
            ...m,
            sources: sourcesMap[m.id] || [],
        }));
        res.json({ conversation, messages: formattedMessages });
    }
    catch (err) {
        console.error('Get conversation error:', err);
        res.status(500).json({ error: 'Failed to get conversation.' });
    }
}
async function deleteConversation(req, res) {
    try {
        const userId = req.user.id;
        const convId = req.params.id;
        const result = index_js_1.db.prepare(`
      DELETE FROM conversations WHERE id = ? AND userId = ?
    `).run(convId, userId);
        if (result.changes === 0) {
            res.status(404).json({ error: 'Conversation not found or unauthorized.' });
            return;
        }
        res.json({ message: 'Conversation deleted successfully.' });
    }
    catch (err) {
        console.error('Delete conversation error:', err);
        res.status(500).json({ error: 'Failed to delete conversation.' });
    }
}
