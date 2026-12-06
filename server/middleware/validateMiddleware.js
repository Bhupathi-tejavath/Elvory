const AppError = require('../utils/AppError');

/**
 * Validates req[source] against a Zod schema and replaces req[source] with parsed data.
 */
const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    const firstMsg = details[0]?.message || 'Validation failed';
    return next(new AppError(firstMsg, 400, details));
  }
  req[source] = result.data;
  return next();
};

module.exports = validate;
