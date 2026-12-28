// Uso: npm run make-admin -- voce@email.com   (depois entre pelo link de e-mail)
import { pool } from '../src/db/pool.js';
const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes('@')) throw new Error('Informe o e-mail');
await pool.query("INSERT INTO users (email, role) VALUES ($1,'admin') ON CONFLICT ((lower(email))) DO UPDATE SET role = 'admin'", [email]);
console.log('Administrador definido.');
await pool.end();
