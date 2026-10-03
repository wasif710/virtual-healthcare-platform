export function validateRequest(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const fieldErrors = {};
      const formErrors = [];

      for (const issue of result.error.issues) {
        // Reject unexpected fields without repeating their supplied names.
        if (issue.code === 'unrecognized_keys') {
          formErrors.push('Request contains unsupported fields.');
          continue;
        }

        const field = issue.path.join('.');

        if (!field) {
          formErrors.push(issue.message);
          continue;
        }

        // Show the first useful error for each field.
        if (!Object.hasOwn(fieldErrors, field)) {
          fieldErrors[field] = issue.message;
        }
      }

      return res.status(400).json({
        success: false,
        message: 'Please check the information you entered.',
        errors: {
          fields: fieldErrors,
          form: formErrors,
        },
      });
    }

    // Controllers use only the validated and normalized input.
    req.validatedBody = result.data;

    return next();
  };
}