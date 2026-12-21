import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { db, initDatabase, flushDatabase } from './index.js';
import { pgPool } from './postgres.js';

async function seed() {
  await initDatabase();

  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash('admin123', 10);
  const studentPasswordHash = await bcrypt.hash('student123', 10);

  // Check if admin exists
  const adminRow = db.prepare(`SELECT * FROM users WHERE email = ?`).get('admin@college.edu') as any;
  if (!adminRow) {
    db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, role, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('admin_id_1', 'System Administrator', 'admin@college.edu', passwordHash, 'ADMIN', now, now);
    console.log('✅ Created Admin user: admin@college.edu / admin123');
  } else if (adminRow.passwordHash === 'hashed') {
    db.prepare(`UPDATE users SET passwordHash = ? WHERE id = ?`).run(passwordHash, adminRow.id);
    console.log('✅ Updated Admin user password hash: admin123');
  }

  // Check if student exists
  const studentRow = db.prepare(`SELECT * FROM users WHERE email = ?`).get('student@college.edu') as any;
  if (!studentRow) {
    db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, role, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('student_id_1', 'John Student', 'student@college.edu', studentPasswordHash, 'STUDENT', now, now);
    console.log('✅ Created Student user: student@college.edu / student123');
  } else if (studentRow.passwordHash === 'hashed') {
    db.prepare(`UPDATE users SET passwordHash = ? WHERE id = ?`).run(studentPasswordHash, studentRow.id);
    console.log('✅ Updated Student user password hash: student123');
  }

  await flushDatabase();
  if (pgPool) {
    await pgPool.end();
  }
  console.log('🌱 Seed complete.');
}

seed().catch((err) => {
  console.error('Failed to seed database:', err);
  process.exit(1);
});
