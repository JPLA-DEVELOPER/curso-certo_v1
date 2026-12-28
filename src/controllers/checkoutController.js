import { payments } from '../services/paymentService.js';
export const pix = async (req, res) => res.status(201).json(await payments.checkout(req.valid.body));
export const status = async (req, res) => res.set('Cache-Control', 'no-store').json(await payments.status(req.valid.body));
