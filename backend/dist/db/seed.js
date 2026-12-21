"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const index_js_1 = require("./index.js");
const postgres_js_1 = require("./postgres.js");
async function seed() {
    await (0, index_js_1.initDatabase)();
    const now = new Date().toISOString();
    const passwordHash = await bcryptjs_1.default.hash('admin123', 10);
    const studentPasswordHash = await bcryptjs_1.default.hash('student123', 10);
    // Check if admin exists
    const adminRow = index_js_1.db.prepare(`SELECT * FROM users WHERE email = ?`).get('admin@college.edu');
    if (!adminRow) {
        index_js_1.db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, role, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('admin_id_1', 'System Administrator', 'admin@college.edu', passwordHash, 'ADMIN', now, now);
        console.log('✅ Created Admin user: admin@college.edu / admin123');
    }
    else if (adminRow.passwordHash === 'hashed') {
        index_js_1.db.prepare(`UPDATE users SET passwordHash = ? WHERE id = ?`).run(passwordHash, adminRow.id);
        console.log('✅ Updated Admin user password hash: admin123');
    }
    // Check if student exists
    const studentRow = index_js_1.db.prepare(`SELECT * FROM users WHERE email = ?`).get('student@college.edu');
    if (!studentRow) {
        index_js_1.db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, role, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('student_id_1', 'John Student', 'student@college.edu', studentPasswordHash, 'STUDENT', now, now);
        console.log('✅ Created Student user: student@college.edu / student123');
    }
    else if (studentRow.passwordHash === 'hashed') {
        index_js_1.db.prepare(`UPDATE users SET passwordHash = ? WHERE id = ?`).run(studentPasswordHash, studentRow.id);
        console.log('✅ Updated Student user password hash: student123');
    }
    await (0, index_js_1.flushDatabase)();
    if (postgres_js_1.pgPool) {
        await postgres_js_1.pgPool.end();
    }
    console.log('🌱 Seed complete.');
}
seed().catch((err) => {
    console.error('Failed to seed database:', err);
    process.exit(1);
});
