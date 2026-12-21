# RAG-Based College Chatbot 🎓🤖

An AI-powered Information Assistant built using **Retrieval-Augmented Generation (RAG)** with a modern **AI SaaS + Academic** visual design palette. The application provides users with natural language answers grounded strictly in uploaded official documents (PDF, DOCX, DOC, TXT, CSV), displaying exact source citations (Document Name and Page Numbers) while guarding against AI hallucinations.

---

## ✨ Recent Improvements & Fixes

### ⚡ Fast, Reliable RAG & LLM Pipeline
- **Fast Gemini Model Routing & Timeouts ([llmService.ts](file:///c:/PROJECTS/RAG%20chart/backend/src/services/llm/llmService.ts)):** Uses verified fast Gemini models (`gemini-3-flash-preview`, `gemini-flash-lite-latest`) with a 12-second per-model timeout to prevent hanging searches, and caches `401` OpenAI key failures so subsequent queries do not waste time retrying an invalid key.
- **Word-Boundary Anti-Hallucination Retrieval ([vectorStore.ts](file:///c:/PROJECTS/RAG%20chart/backend/src/services/vector/vectorStore.ts)):** Replaced raw substring checks with word-boundary and inflection matching (`matchesTerm`) and requires lexical/expanded term overlap when query terms are present, preventing unrelated hash collisions from triggering false citations.
- **Clean Word-Aligned Chunking ([chunker.ts](file:///c:/PROJECTS/RAG%20chart/backend/src/services/document/chunker.ts)):** Overlapping chunk windows now align to whitespace boundaries so words are never split in half across chunks.
- **Database & Seeding Fixes ([db/index.ts](file:///c:/PROJECTS/RAG%20chart/backend/src/db/index.ts), [seed.ts](file:///c:/PROJECTS/RAG%20chart/backend/src/db/seed.ts)):**
  - Fixed `UPDATE documents` to handle `'READY'`, `'PROCESSING'`, and `'FAILED'` status transitions accurately.
  - Fixed `DELETE FROM conversations` so it only removes the matching `(id, userId)` conversation along with its messages and `message_sources`.
  - Added `await initDatabase()`, `flushDatabase()`, and `pgPool.end()` in `seed.ts` so seeded accounts persist cleanly to PostgreSQL and JSON fallback.

### 🎨 Full-Width UI, Rich Markdown & Color System
- **Full-Width Workspace & Responsive Search Bar ([index.css](file:///c:/PROJECTS/RAG%20chart/frontend/src/index.css), [Chat.tsx](file:///c:/PROJECTS/RAG%20chart/frontend/src/pages/Chat.tsx), [Sidebar.tsx](file:///c:/PROJECTS/RAG%20chart/frontend/src/components/Sidebar.tsx)):** Added all missing layout, flex, sizing, border, shadow, and hover utilities so the chat panel, full-width question input, and Send button render cleanly across the entire screen.
- **Rich Markdown Answer Rendering ([FormattedMessage.tsx](file:///c:/PROJECTS/RAG%20chart/frontend/src/components/FormattedMessage.tsx)):** Headings (`#`–`####`), bold/italic text, bullet & numbered lists, dividers, inline code, and dark code blocks render cleanly instead of raw markdown characters.
- **History Deep-Linking & Auth Interceptor ([History.tsx](file:///c:/PROJECTS/RAG%20chart/frontend/src/pages/History.tsx), [api.ts](file:///c:/PROJECTS/RAG%20chart/frontend/src/services/api.ts)):** Clicking a conversation in `/history` opens `/chat?id=<conversationId>` directly, and `403 Forbidden` responses no longer clear the user's login session (only `401` triggers auto-logout).

---

## 🎨 Design System & Color Palette

Built using a clean **AI SaaS + Academic** layout with vibrant gradients and clear contrast:

- **Primary (`#4F46E5` Indigo → `#6D28D9` / `#7C3AED` Violet):** Primary actions, active navigation items, user message bubbles, Send/New Conversation buttons, and brand elements.
- **Secondary (`#7C3AED` Violet):** AI source citations, grounded context badges, and admin role indicators.
- **AI Accent (`#06B6D4` Cyan → `#3B82F6` Blue):** AI assistant avatar, chatbot status indicators, and pulsing search loaders.
- **Main Background (`#F4F6FB`):** Soft tinted slate canvas with subtle indigo/cyan radial accents.
- **Surfaces & Cards (`#FFFFFF`):** Crisp white cards, search panels, and dashboard containers with `#E2E8F0` borders.
- **Typography:** `#0F172A` (Headings), `#334155` (Body text), and `#64748B` (Muted labels).

---

## 🔒 Separate Dedicated User Login Audit Store (`/admin/logs`)

User login authentication events are stored completely separately from the document management dashboard in a dedicated database store (`login_logs` table) and rendered on a separate, confidential Admin route: **`/admin/logs`**.

### Features of the Separate Audit Store:
1. **Automatic Background Logging**: On every successful authentication via `POST /api/auth/login`, the backend captures:
   - User Name & Email
   - Role (`STUDENT` or `ADMIN`)
   - IP Address (`127.0.0.1` or client IP)
   - Exact ISO Timestamp
2. **Dedicated Route & View (`/admin/logs`)**:
   - Access is restricted exclusively to Administrators via `requireAdmin` middleware.
   - Non-admin attempts return a `403 Forbidden` error.
3. **Advanced Filtering & CSV Export**:
   - Filter by Role (All, Students, Administrators).
   - Search by Name, Email, or IP Address.
   - One-click **Export CSV** button to download full audit history reports (`user_login_audit_logs.csv`).

---

## 🔑 How to Add LLM API Keys (Google Gemini or OpenAI) (Step-by-Step)

The chatbot supports both **Google Gemini** (`GEMINI_API_KEY`) and **OpenAI** (`OPENAI_API_KEY`) for generating grounded responses.

### Option A: Adding Google Gemini API Key (`GEMINI_API_KEY`)

1. **Get a Gemini API Key**:
   - Go to [Google AI Studio (aistudio.google.com/app/apikey)](https://aistudio.google.com/app/apikey).
   - Click **Create API Key** and copy the key.

2. **Add Key to `backend/.env`**:
   - Set the `GEMINI_API_KEY` variable in [`backend/.env`](file:///c:/PROJECTS/RAG%20chart/backend/.env):
     ```env
     GEMINI_API_KEY=YourActualGeminiApiKeyHere
     ```
   - Save the file.

### Option B: Adding OpenAI API Key (`OPENAI_API_KEY`)

1. **Get an OpenAI API Key**:
   - Go to [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
   - Sign in, click **Create new secret key**, and copy the key (`sk-...`).

2. **Add Key to `backend/.env`**:
   - Open [`backend/.env`](file:///c:/PROJECTS/RAG%20chart/backend/.env) and set `OPENAI_API_KEY`:
     ```env
     PORT=5000
     DATABASE_PATH=./college_rag.db
     JWT_SECRET=college_rag_super_secret_jwt_key_2026
     GEMINI_API_KEY=
     OPENAI_API_KEY=sk-proj-YourActualOpenAiKeyHere
     VECTOR_SIMILARITY_THRESHOLD=0.35
     MAX_SEARCH_RESULTS=5
     ```
   - Save the file.

---

### Step-by-Step Execution Flow

1. **Start Both Servers (Recommended from Root)**:
   ```bash
   npm run dev
   ```
   Or start them separately:
   ```bash
   cd backend && npm run dev
   cd frontend && npm run dev:frontend-only
   ```

2. **Upload Documents (Admin)**:
   - Log in as Admin (`admin@college.edu` / `admin123`) -> Go to `/admin` -> Upload PDF/DOCX/DOC/TXT/CSV files.
   - Wait until document status shows **`READY`**.

3. **Ask Questions & Get Grounded Answers (Student / User)**:
   - Log in as Student (`student@college.edu` / `student123`) -> Go to `/chat`.
   - Ask any question (e.g., *"What are the library opening hours on weekdays?"*).
   - The backend retrieves matching chunks, sends them to **Gemini** (`gemini-3-flash-preview` / `gemini-flash-lite-latest`) or **OpenAI** (`gpt-4o-mini`) with a local synthesis fallback, and displays a formatted answer with clickable source citations.

---

## 📐 System Architecture

```text
                               ┌─────────────────────────┐
                               │     Student / Admin     │
                               └────────────┬────────────┘
                                            │
                                            ▼
                               ┌─────────────────────────┐
                               │   React + Vite Frontend │
                               │   AI SaaS Academic UI   │
                               └────────────┬────────────┘
                                            │ REST API
                                            ▼
                               ┌─────────────────────────┐
                               │ Express + Node Backend  │
                               │ JWT Auth & Role Access  │
                               └──────┬───────────┬──────┘
                                      │           │
                     ┌────────────────┘           └────────────────┐
                     ▼                                             ▼
          ┌─────────────────────┐                       ┌─────────────────────┐
          │ Document Processing │                       │ Vector Similarity   │
          │ Text Extractor      │                       │ Search Engine       │
          │ Word-Aligned Chunker│                       │ (Cosine & Boundaries)│
          └──────────┬──────────┘                       └──────────┬──────────┘
                     │                                             │
                     └────────────────────┬────────────────────────┘
                                          │
                                          ▼
                               ┌─────────────────────┐
                               │  RAG LLM Service    │
                               │  Gemini / OpenAI /  │
                               │  Grounded Fallback  │
                               └─────────────────────┘
```

---

## ⚡ Key Features

- **🔐 Role-Based Authentication**: JWT-secured login & registration for `STUDENT` and `ADMIN` users.
- **🔒 Separate Audit Log Page (`/admin/logs`)**: Dedicated, confidential Admin view with role filters, text search, and CSV export.
- **📄 Document Processing Pipeline**: Automated extraction from PDFs (page-aware), Word DOCX/DOC, TXT, and CSV files into overlapping word-aligned searchable text chunks.
- **🔎 Hybrid Vector & Keyword Search**: Combines 128-dim vector similarity with word-boundary matching and domain abbreviation expansion.
- **🎯 Grounded RAG Answers**: Synthesizes formatted Markdown responses strictly using retrieved document context.
- **🛡️ Anti-Hallucination Guard**: If no relevant document chunks match, the bot responds: *"I couldn't find this information in the college knowledge base. Please check the official college notices or contact the administration."*
- **📌 Interactive Source Citations**: Shows clickable source tags featuring Document Name, Page Number, and match confidence percentage.
- **📊 Admin Dashboard**: Displays real-time metrics (Total Documents, Searchable Chunks, Queries, Ready/Processing status) with document upload, reprocessing, and vector deletion controls.
- **🚀 Dual Storage & LLM Mode**: Automatically connects to PostgreSQL when available or falls back seamlessly to `college_rag.json`, and supports Gemini, OpenAI, or grounded local synthesis.

---

## 🛠️ Step-by-Step Installation & Setup Guide

### 1. Prerequisites
- **Node.js**: `v18.0.0` or higher
- **npm**: `v9.0.0` or higher

---

### 2. Backend Setup

1. Navigate to `backend/` and install dependencies:
   ```bash
   cd backend
   npm install
   ```

2. Configure environment variables in `backend/.env` (`PORT`, `JWT_SECRET`, `GEMINI_API_KEY` / `OPENAI_API_KEY`, and optional `DATABASE_URL`).

3. Seed default Admin and Student accounts:
   ```bash
   npm run seed
   ```

4. Start the backend development server:
   ```bash
   npm run dev
   ```
   *The backend runs on `http://localhost:5000`.*

---

### 3. Frontend Setup

1. Navigate to `frontend/` and install dependencies:
   ```bash
   cd frontend
   npm install
   ```

2. Start the Vite React development server (with proxy to backend):
   ```bash
   npm run dev
   ```
   *The frontend app launches at `http://localhost:3000`.*

---

## 📡 REST API Reference

### Authentication
- `POST /api/auth/register` — Register new Student or Admin.
- `POST /api/auth/login` — Authenticate, log login event to database, and receive JWT token.
- `GET /api/auth/me` — Retrieve current authenticated user profile.

### Admin Only
- `GET /api/admin/login-logs` — Retrieve full login audit history (Protected by Admin middleware).
- `GET /api/admin/statistics` — Get document counts, user totals, and query metrics.

### Document Management (Admin Only)
- `GET /api/documents` — List all uploaded documents.
- `GET /api/documents/:id` — Get document details & chunk breakdown.
- `POST /api/documents` — Upload new PDF/DOCX/DOC/TXT/CSV file for indexing.
- `POST /api/documents/:id/reprocess` — Re-extract and re-embed document text.
- `DELETE /api/documents/:id` — Delete document and remove chunk vectors.

### Chat & RAG
- `POST /api/chat` — Send query, execute similarity search, construct context & get formatted answer + sources.
- `GET /api/conversations` — Get user conversation history.
- `GET /api/conversations/:id` — Get messages & sources for a conversation.
- `DELETE /api/conversations/:id` — Delete a conversation thread.

---

## 🚀 Production Deployment

- **Frontend**: Build `frontend/docs` (`npm run build --prefix frontend`) and deploy to GitHub Pages, [Vercel](https://vercel.com), or [Netlify](https://netlify.com).
- **Backend**: Build `backend/dist` (`npm run build --prefix backend`) and deploy to [Render](https://render.com), [Railway](https://railway.app), or Docker.
- **Database**: Works out of the box with `college_rag.json` or connects to PostgreSQL (`DATABASE_URL`).
