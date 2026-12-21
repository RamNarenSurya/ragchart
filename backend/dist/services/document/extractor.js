"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractTextFromFile = extractTextFromFile;
exports.cleanText = cleanText;
const fs_1 = __importDefault(require("fs"));
const pdf_parse_1 = __importDefault(require("pdf-parse"));
const mammoth_1 = __importDefault(require("mammoth"));
async function extractTextFromFile(filePath, mimeType, filename) {
    const extension = filename.split('.').pop()?.toLowerCase();
    if (mimeType.includes('pdf') || extension === 'pdf') {
        return extractFromPdf(filePath);
    }
    else if (mimeType.includes('wordprocessingml') ||
        mimeType.includes('msword') ||
        extension === 'docx' ||
        extension === 'doc') {
        return extractFromDocx(filePath);
    }
    else {
        // Plain text or CSV or fallback
        return extractFromTxt(filePath);
    }
}
async function extractFromPdf(filePath) {
    const dataBuffer = fs_1.default.readFileSync(filePath);
    const pages = [];
    // pdf-parse callback to capture page numbers
    const renderPage = (pageData) => {
        return pageData.getTextContent().then((textContent) => {
            let lastY, text = '';
            for (const item of textContent.items) {
                if (lastY === item.transform[5] || !lastY) {
                    text += item.str + ' ';
                }
                else {
                    text += '\n' + item.str + ' ';
                }
                lastY = item.transform[5];
            }
            pages.push({
                pageNumber: pageData.pageIndex + 1,
                text: cleanText(text),
            });
            return text;
        });
    };
    const data = await (0, pdf_parse_1.default)(dataBuffer, { pagerender: renderPage });
    // If pages array wasn't populated properly by pagerender
    if (pages.length === 0) {
        const totalPages = data.numpages || 1;
        const splitText = data.text.split('\n\n');
        const chunksPerPage = Math.ceil(splitText.length / totalPages);
        for (let i = 0; i < totalPages; i++) {
            const pageContent = splitText.slice(i * chunksPerPage, (i + 1) * chunksPerPage).join('\n');
            pages.push({
                pageNumber: i + 1,
                text: cleanText(pageContent),
            });
        }
    }
    return {
        text: cleanText(data.text),
        pages,
    };
}
async function extractFromDocx(filePath) {
    const result = await mammoth_1.default.extractRawText({ path: filePath });
    const cleaned = cleanText(result.value);
    // Divide into estimated pages based on ~1500 chars per page
    const pages = [];
    const pageSize = 1500;
    const totalLength = cleaned.length;
    let offset = 0;
    let pageNum = 1;
    while (offset < totalLength) {
        const end = Math.min(offset + pageSize, totalLength);
        pages.push({
            pageNumber: pageNum++,
            text: cleaned.substring(offset, end),
        });
        offset = end;
    }
    if (pages.length === 0) {
        pages.push({ pageNumber: 1, text: cleaned });
    }
    return {
        text: cleaned,
        pages,
    };
}
async function extractFromTxt(filePath) {
    const content = fs_1.default.readFileSync(filePath, 'utf-8');
    const cleaned = cleanText(content);
    const pages = [];
    const pageSize = 1500;
    let offset = 0;
    let pageNum = 1;
    while (offset < cleaned.length) {
        const end = Math.min(offset + pageSize, cleaned.length);
        pages.push({
            pageNumber: pageNum++,
            text: cleaned.substring(offset, end),
        });
        offset = end;
    }
    if (pages.length === 0) {
        pages.push({ pageNumber: 1, text: cleaned });
    }
    return {
        text: cleaned,
        pages,
    };
}
function cleanText(text) {
    return text
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n/g, '\n\n')
        .trim();
}
