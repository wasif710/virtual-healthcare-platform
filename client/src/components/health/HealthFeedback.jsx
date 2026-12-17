export default function HealthFeedback({ error, success }) {
  const fields = error?.errors?.fields || {};

  const messages = Object.values(fields)
    .flat()
    .filter((message) => typeof message === 'string');

  const uniqueMessages = [...new Set(messages)];

  return (
    <>
      {error && (
        <div className="alert alert-danger" role="alert">
          <p className="mb-0">
            {error.message || 'The request could not be completed.'}
          </p>

          {uniqueMessages.length > 0 && (
            <ul className="mt-2 mb-0">
              {uniqueMessages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {success && (
        <div className="alert alert-success" role="status">
          {success}
        </div>
      )}
    </>
  );
}