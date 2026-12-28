import * as exams from '../services/examService.js';
export async function list(req, res) {
  res.json({ data: await exams.list(req.valid.query) });
}
