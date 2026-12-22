import { Response } from 'express';
import { randomUUID } from 'crypto';
import path from 'path';
import fs from 'fs';
import { db, flushDatabase } from '../db/index.js';
import { AuthRequest } from '../middleware/auth.js';
import { extractTextFromFile } from '../services/document/extractor.js';
import { chunkDocumentPages } from '../services/document/chunker.js';
import { storeDocumentChunks, deleteDocumentChunks } from '../services/vector/vectorStore.js';

export async function uploadDocument(req: AuthRequest, res: Response) {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No document file uploaded.' });
      return;
    }

    const { title } = req.body;
    const file = req.file;
    const documentId = randomUUID();
    const docTitle = title || file.originalname;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO documents (id, title, filename, fileType, fileSize, storagePath, uploadedBy, status, chunkCount, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      documentId,
      docTitle,
      file.originalname,
      file.mimetype,
      file.size,
      file.path,
      req.user!.id,
      'PROCESSING',
      0,
      now,
      now
    );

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
  } catch (err) {
    console.error('Upload document error:', err);
    res.status(500).json({ error: 'Failed to upload document.' });
  }
}

export async function processDocumentTask(
  documentId: string,
  filePath: string,
  mimeType: string,
  filename: string
) {
  const now = new Date().toISOString();
  try {
    console.log(`⏳ Starting document processing for: ${filename} (ID: ${documentId})`);

    // 1. Extract text
    const extraction = await extractTextFromFile(filePath, mimeType, filename);

    // 2. Chunk text
    const chunks = chunkDocumentPages(extraction.pages);

    // 3. Clear existing chunks if any
    await deleteDocumentChunks(documentId);

    // 4. Store chunks & embeddings
    const storedCount = await storeDocumentChunks(documentId, chunks);

    // 5. Update document status
    db.prepare(`
      UPDATE documents 
      SET status = 'READY', chunkCount = ?, updatedAt = ?
      WHERE id = ?
    `).run(storedCount, now, documentId);

    await flushDatabase();

    console.log(`✅ Document processing READY: ${filename} (${storedCount} chunks)`);
  } catch (err) {
    console.error(`❌ Document processing FAILED for ${filename}:`, err);
    db.prepare(`
      UPDATE documents 
      SET status = 'FAILED', updatedAt = ?
      WHERE id = ?
    `).run(now, documentId);
  }
}

export async function listDocuments(req: AuthRequest, res: Response) {
  try {
    const documents = db.prepare(`
      SELECT d.*, u.name as uploadedByName 
      FROM documents d
      LEFT JOIN users u ON d.uploadedBy = u.id
      ORDER BY d.createdAt DESC
    `).all();

    res.json({ documents });
  } catch (err) {
    console.error('List documents error:', err);
    res.status(500).json({ error: 'Failed to list documents.' });
  }
}

function formatDocLabel(title: string, filename: string): string {
  const raw = (title || filename || 'Document').replace(/\.(pdf|docx?|txt|csv)$/i, '');
  return raw.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function toTitleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractQuestionsForDocument(docLabel: string, chunks: any[]): string[] {
  const questions: string[] = [];
  const seen = new Set<string>();
  const addQ = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      questions.push(clean);
    }
  };

  const combinedText = chunks
    .slice(0, 4)
    .map((c) => c.content || '')
    .join('\n');
  const lines = combinedText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (questions.length >= 4) break;

    // Pattern 1: Day X / Module X / Unit X / Chapter X
    const moduleMatch = line.match(/^(Day|Module|Unit|Chapter|Week|Part)\s*(\d+(?:\s*[-–—]\s*\d+)?)\s*[:\-–—]\s*(.{4,70})/i);
    if (moduleMatch) {
      const label = `${moduleMatch[1]} ${moduleMatch[2]}`.replace(/\s+/g, ' ');
      const topic = moduleMatch[3].replace(/[.,;]+$/, '').trim();
      addQ(`Explain ${label} (${topic}) from ${docLabel}`);
      continue;
    }

    // Pattern 1b: Syllabus table row like "1 Introduction to Python... " or "2 Python Fundamentals – variables..."
    const tableRowMatch = line.match(/^(\d{1,2})\s+([A-Z][A-Za-z0-9 &\/\-]{3,45})\s*[–\-—:]\s*(.{4,70})/);
    if (tableRowMatch) {
      const dayNum = tableRowMatch[1];
      const titlePart = tableRowMatch[2].trim();
      addQ(`Explain Day ${dayNum}: ${titlePart} in ${docLabel}`);
      continue;
    }

    // Pattern 2: Numbered section headings like "1. OPERATING HOURS" or "2. MERIT SCHOLARSHIP"
    const numberedHeading = line.match(/^\d+\.\s+([A-Za-z][A-Za-z0-9 &\/\-]{3,50})$/);
    if (numberedHeading) {
      const heading = toTitleCase(numberedHeading[1].trim());
      addQ(`What are the ${heading} details in ${docLabel}?`);
      continue;
    }

    // Pattern 3: Key-value or colon headings like "Eligibility: ..." or "Operating Hours: ..."
    const colonHeading = line.match(/^[-*•]?\s*([A-Za-z][A-Za-z0-9 &\/\-]{3,35}):\s+.{5,}/);
    if (colonHeading) {
      const topic = colonHeading[1].trim();
      if (!/^(note|example|source|page)$/i.test(topic)) {
        addQ(`What does ${docLabel} say about ${topic}?`);
      }
    }
  }

  // Fallback general question based on the uploaded document itself
  if (questions.length === 0) {
    addQ(`Summarize the key information in ${docLabel}`);
  }
  if (questions.length < 2) {
    addQ(`What are the main topics covered in ${docLabel}?`);
  }

  return questions;
}

export async function getSuggestedQuestions(req: AuthRequest, res: Response) {
  try {
    const documents = db.prepare(`
      SELECT d.*, u.name as uploadedByName 
      FROM documents d
      LEFT JOIN users u ON d.uploadedBy = u.id
      ORDER BY d.createdAt DESC
    `).all() as any[];

    const readyDocs = documents.filter((d) => d.status === 'READY');
    if (readyDocs.length === 0) {
      res.json({ suggestions: [] });
      return;
    }

    const perDocQuestions: string[][] = readyDocs.map((doc) => {
      const chunks = db.prepare(`
        SELECT id, chunkIndex, pageNumber, content, createdAt 
        FROM document_chunks 
        WHERE documentId = ? 
        ORDER BY chunkIndex ASC
      `).all(doc.id) as any[];
      const label = formatDocLabel(doc.title, doc.filename);
      return extractQuestionsForDocument(label, chunks);
    });

    // Round-robin pick across all uploaded READY documents up to 6 suggestions
    const suggestions: string[] = [];
    const seen = new Set<string>();
    let round = 0;
    while (suggestions.length < 6) {
      let addedInRound = false;
      for (const list of perDocQuestions) {
        if (round < list.length) {
          const q = list[round];
          const key = q.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            suggestions.push(q);
            addedInRound = true;
            if (suggestions.length >= 6) break;
          }
        }
      }
      if (!addedInRound) break;
      round++;
    }

    res.json({ suggestions });
  } catch (err) {
    console.error('Get suggested questions error:', err);
    res.status(500).json({ error: 'Failed to generate suggested questions.' });
  }
}

export async function getDocumentById(req: AuthRequest, res: Response) {
  try {
    const document = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
    if (!document) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const chunks = db.prepare(`
      SELECT id, chunkIndex, pageNumber, content, createdAt 
      FROM document_chunks 
      WHERE documentId = ? 
      ORDER BY chunkIndex ASC
    `).all(req.params.id);

    res.json({ document, chunks });
  } catch (err) {
    console.error('Get document error:', err);
    res.status(500).json({ error: 'Failed to get document.' });
  }
}

export async function reprocessDocument(req: AuthRequest, res: Response) {
  try {
    const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as any;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    db.prepare(`UPDATE documents SET status = 'PROCESSING', updatedAt = ? WHERE id = ?`)
      .run(new Date().toISOString(), doc.id);

    processDocumentTask(doc.id, doc.storagePath, doc.fileType, doc.filename).catch((err) => {
      console.error(`Error reprocessing document ${doc.id}:`, err);
    });

    res.json({ message: 'Document reprocessing initiated.', documentId: doc.id });
  } catch (err) {
    console.error('Reprocess document error:', err);
    res.status(500).json({ error: 'Failed to reprocess document.' });
  }
}

export async function deleteDocument(req: AuthRequest, res: Response) {
  try {
    const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as any;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    // Delete chunks from vector database
    await deleteDocumentChunks(doc.id);

    // Delete file from disk if exists
    if (fs.existsSync(doc.storagePath)) {
      try {
        fs.unlinkSync(doc.storagePath);
      } catch (e) {
        console.warn('Could not delete file from storage:', e);
      }
    }

    // Delete document row
    db.prepare(`DELETE FROM documents WHERE id = ?`).run(doc.id);

    res.json({ message: 'Document and its vector chunks deleted successfully.' });
  } catch (err) {
    console.error('Delete document error:', err);
    res.status(500).json({ error: 'Failed to delete document.' });
  }
}
