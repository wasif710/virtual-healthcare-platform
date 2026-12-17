export function consultationTiming(record, now) {
  const start = Date.parse(record?.startsAt);
  const cutoff = Date.parse(record?.startCutoffAt) ||
    Date.parse(record?.endsAt) + 10 * 60 * 1000;
  const startAllowed = Number.isFinite(now) && now <= cutoff && (record?.mode === 'online' || now >= start);
  return {
    canStart: record?.status === 'scheduled' && startAllowed,
    canMarkAbsent: record?.status === 'scheduled' && now > cutoff,
    canJoinZoom: Boolean(record?.mode === 'online' && record.zoomJoinUrl &&
      record.status === 'in-progress'),
  };
}
