import { pool } from '../db/pool.js';
export const ping = () => pool.query('SELECT 1');
