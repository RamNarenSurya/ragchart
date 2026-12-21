"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const index_js_1 = require("../config/index.js");
const documentController_js_1 = require("../controllers/documentController.js");
const auth_js_1 = require("../middleware/auth.js");
if (!fs_1.default.existsSync(index_js_1.config.uploadDir)) {
    fs_1.default.mkdirSync(index_js_1.config.uploadDir, { recursive: true });
}
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, index_js_1.config.uploadDir);
    },
    filename: (_req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `${uniqueSuffix}-${file.originalname}`);
    },
});
const upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
    fileFilter: (_req, file, cb) => {
        const allowedExts = ['.pdf', '.docx', '.doc', '.txt', '.csv'];
        const ext = path_1.default.extname(file.originalname).toLowerCase();
        if (allowedExts.includes(ext)) {
            cb(null, true);
        }
        else {
            cb(new Error(`File format ${ext} is not supported. Please upload PDF, DOCX, or TXT documents.`));
        }
    },
});
const router = (0, express_1.Router)();
router.use(auth_js_1.authenticateToken);
router.get('/documents', documentController_js_1.listDocuments);
router.get('/documents/suggestions', documentController_js_1.getSuggestedQuestions);
router.get('/documents/:id', documentController_js_1.getDocumentById);
// Admin-only document actions
router.post('/documents', auth_js_1.requireAdmin, upload.single('file'), documentController_js_1.uploadDocument);
router.post('/documents/:id/reprocess', auth_js_1.requireAdmin, documentController_js_1.reprocessDocument);
router.delete('/documents/:id', auth_js_1.requireAdmin, documentController_js_1.deleteDocument);
exports.default = router;
