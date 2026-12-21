"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chunkDocumentPages = chunkDocumentPages;
function chunkDocumentPages(pages, options = {}) {
    const chunkSize = options.chunkSize || 700;
    const chunkOverlap = options.chunkOverlap || 120;
    const chunks = [];
    let globalChunkIndex = 0;
    for (const page of pages) {
        const text = page.text.trim();
        if (!text)
            continue;
        if (text.length <= chunkSize) {
            chunks.push({
                chunkIndex: globalChunkIndex++,
                pageNumber: page.pageNumber,
                content: text,
            });
            continue;
        }
        // Split page text into overlapping windows
        let start = 0;
        while (start < text.length) {
            let end = start + chunkSize;
            // Try to break at natural boundary (newline or period)
            if (end < text.length) {
                const boundary = text.lastIndexOf('\n', end);
                const periodBoundary = text.lastIndexOf('. ', end);
                const chosenBoundary = Math.max(boundary, periodBoundary);
                if (chosenBoundary > start + chunkSize / 2) {
                    end = chosenBoundary + 1;
                }
            }
            else {
                end = text.length;
            }
            const chunkText = text.substring(start, end).trim();
            if (chunkText.length > 20) {
                chunks.push({
                    chunkIndex: globalChunkIndex++,
                    pageNumber: page.pageNumber,
                    content: chunkText,
                });
            }
            if (end >= text.length)
                break;
            let nextStart = end - chunkOverlap;
            if (nextStart > start && nextStart < text.length) {
                const spaceIdx = text.indexOf(' ', nextStart);
                const newlineIdx = text.indexOf('\n', nextStart);
                const boundaryCandidates = [spaceIdx, newlineIdx].filter((idx) => idx !== -1 && idx < end);
                if (boundaryCandidates.length > 0) {
                    nextStart = Math.min(...boundaryCandidates) + 1;
                }
            }
            start = nextStart;
        }
    }
    return chunks;
}
