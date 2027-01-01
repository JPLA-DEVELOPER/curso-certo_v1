import { fillContact } from '../repositories/userRepository.js';
import { payments } from '../services/paymentService.js';
export async function pix(req, res) {
  const { name, phone, ...data } = req.valid.body;
  const order = await payments.checkout(data);
  await fillContact(data.email, name, phone);
  res.status(201).json(order);
}
export async function link(req, res) {
  const { name, phone, ...data } = req.valid.body;
  const order = await payments.checkout({ ...data, hosted: true });
  await fillContact(data.email, name, phone);
  res.status(201).json(order);
}
export const status = async (req, res) => res.set('Cache-Control', 'no-store').json(await payments.status(req.valid.body));
