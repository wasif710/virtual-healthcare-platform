import { useEffect, useState } from 'react';
import { apiRequest } from '../api/apiClient.js';
export function useAdminData(path) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [failure, setFailure] = useState(null);
  const key = `${path}/${revision}`;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch((error) => { if (!controller.signal.aborted) setFailure({ key, message: error.message }); });
    return () => controller.abort();
  }, [key, path]);
  const data = state?.key === key ? state.data : null;
  const error = failure?.key === key ? failure.message : '';
  return { data, error, loading: !data && !error, refresh: () => setRevision((value) => value + 1) };
}
