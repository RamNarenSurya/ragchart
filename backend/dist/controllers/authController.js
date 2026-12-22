"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = register;
exports.checkEmail = checkEmail;
exports.login = login;
exports.me = me;
exports.logout = logout;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const crypto_1 = require("crypto");
const index_js_1 = require("../db/index.js");
const index_js_2 = require("../config/index.js");
async function register(req, res) {
    try {
        const { name, email, password, role } = req.body;
        if (!name || !email || !password) {
            res.status(400).json({ error: 'Name, email, and password are required.' });
            return;
        }
        const existing = index_js_1.db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
        if (existing) {
            res.status(400).json({ error: 'User with this email already exists.' });
            return;
        }
        const userRole = role === 'ADMIN' ? 'ADMIN' : 'STUDENT';
        const passwordHash = await bcryptjs_1.default.hash(password, 10);
        const userId = (0, crypto_1.randomUUID)();
        const now = new Date().toISOString();
        index_js_1.db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, role, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId, name, email.toLowerCase().trim(), passwordHash, userRole, now, now);
        const token = jsonwebtoken_1.default.sign({ id: userId, name, email: email.toLowerCase().trim(), role: userRole }, index_js_2.config.jwtSecret, { expiresIn: '7d' });
        res.status(201).json({
            token,
            user: {
                id: userId,
                name,
                email: email.toLowerCase().trim(),
                role: userRole,
            },
        });
    }
    catch (err) {
        console.error('Register error:', err);
        res.status(500).json({ error: 'Internal server error during registration.' });
    }
}
async function checkEmail(req, res) {
    try {
        const { email } = req.body;
        if (!email || !String(email).trim()) {
            res.status(400).json({ error: 'Email is required.' });
            return;
        }
        const normalizedEmail = String(email).toLowerCase().trim();
        const user = index_js_1.db.prepare(`SELECT * FROM users WHERE email = ?`).get(normalizedEmail);
        res.json({
            registered: Boolean(user),
        });
    }
    catch (err) {
        console.error('Check email error:', err);
        res.status(500).json({ error: 'Failed to check user registration status.' });
    }
}
async function login(req, res) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            res.status(400).json({ error: 'Email and password are required.' });
            return;
        }
        const user = index_js_1.db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
        if (!user) {
            res.status(404).json({
                error: 'This email is not registered yet. Please register first before logging in.',
                code: 'NOT_REGISTERED',
            });
            return;
        }
        const isMatch = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!isMatch) {
            res.status(401).json({
                error: 'Incorrect password. Please try again.',
                code: 'INVALID_PASSWORD',
            });
            return;
        }
        const token = jsonwebtoken_1.default.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, index_js_2.config.jwtSecret, { expiresIn: '7d' });
        // Record login audit log into database
        const ipAddress = req.headers['x-forwarded-for'] || req.ip || '127.0.0.1';
        index_js_1.db.prepare(`
      INSERT INTO login_logs (id, userId, userName, userEmail, userRole, ipAddress, loginTime)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run((0, crypto_1.randomUUID)(), user.id, user.name, user.email, user.role, ipAddress, new Date().toISOString());
        res.json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
        });
    }
    catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Internal server error during login.' });
    }
}
async function me(req, res) {
    if (!req.user) {
        res.status(401).json({ error: 'Not authenticated.' });
        return;
    }
    const dbUser = index_js_1.db
        .prepare(`SELECT * FROM users WHERE email = ?`)
        .get(req.user.email.toLowerCase().trim());
    if (!dbUser) {
        res.status(401).json({ error: 'User account is not registered. Please sign up first.' });
        return;
    }
    res.json({
        user: {
            id: dbUser.id,
            name: dbUser.name,
            email: dbUser.email,
            role: dbUser.role,
        },
    });
}
async function logout(req, res) {
    res.json({ message: 'Successfully logged out.' });
}
