"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const cwd = process.cwd();
const possibleEnvPaths = [
    path_1.default.join(cwd, 'backend', '.env'),
    path_1.default.join(cwd, '.env'),
];
for (const envPath of possibleEnvPaths) {
    if (fs_1.default.existsSync(envPath)) {
        dotenv_1.default.config({ path: envPath });
    }
}
exports.config = {
    port: parseInt(process.env.PORT || '5000', 10),
    dbPath: process.env.DATABASE_PATH || './college_rag.db',
    jwtSecret: process.env.JWT_SECRET || 'college_rag_super_secret_jwt_key_2026',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    similarityThreshold: parseFloat(process.env.VECTOR_SIMILARITY_THRESHOLD || '0.35'),
    maxSearchResults: parseInt(process.env.MAX_SEARCH_RESULTS || '5', 10),
    uploadDir: path_1.default.join(process.cwd(), 'uploads'),
    postgresUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
};
