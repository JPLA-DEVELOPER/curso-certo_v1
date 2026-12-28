export const validate = (schemas) => (req, res, next) => {
  const valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      return res.status(400).json({
        error: 'validation_error',
        issues: result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message })),
      });
    }
    valid[part] = result.data;
  }
  req.valid = valid; // no Express 5, req.query é somente leitura
  next();
};
