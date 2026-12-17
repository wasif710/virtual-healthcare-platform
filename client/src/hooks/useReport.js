import { useEffect, useState } from 'react';
import { apiRequest } from '../api/apiClient.js';

export function useReport(path) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState(null);
  const key = path + ':' + revision;

  useEffect(() => {
    const request = new AbortController();
    apiRequest(path, { signal: request.signal })
      .then((data) => {
        if (!request.signal.aborted) setResponse({ key, data });
      })
      .catch((error) => {
        if (!request.signal.aborted) setResponse({ key, error: error.message });
      });
    return () => request.abort();
  }, [key, path]);

  const current = response?.key === key ? response : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: !current,
    refresh: () => setRevision((value) => value + 1),
  };
}
