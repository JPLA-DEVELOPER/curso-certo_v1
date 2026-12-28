import * as exams from '../repositories/examRepository.js';
export const list = ({ state, page, limit }) => exams.listPublished({ state, limit, offset: (page - 1) * limit });
