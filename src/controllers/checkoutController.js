import { fillContact } from '../repositories/userRepository.js';
import { checkoutRole } from '../repositories/catalogRepository.js';
import { HttpError } from '../config/errors.js';
import { payments } from '../services/paymentService.js';

export async function summary(req, res) {
  const role = await checkoutRole(req.valid.params.id);
  if (!role) throw new HttpError(404, 'not_found');
  res.set('Cache-Control', 'public, max-age=60').json(role);
}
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
