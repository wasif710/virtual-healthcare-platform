import pg from 'pg';
import { closePostgres, connectPostgres } from '../src/config/postgres.js';

export async function mockPostgres(query) {
  const original = pg.Pool.prototype.query;
  const originalConnect = pg.Pool.prototype.connect;
  pg.Pool.prototype.query = async (statement, values) => {
    if (statement.includes("to_regclass('vph.users')")) return { rows: [{ ready: true }] };
    return query(statement, values);
  };
  pg.Pool.prototype.connect = async () => ({
    query: async (sql, values) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql) ? { rows: [] } : query(sql, values),
    release() {},
  });

  async function restore() {
    pg.Pool.prototype.query = original;
    pg.Pool.prototype.connect = originalConnect;
    await closePostgres();
  }

  try {
    await connectPostgres('postgresql://mock.invalid/test');
    return restore;
  } catch (error) {
    await restore();
    throw error;
  }
}

export function slotRow(slot) {
  const { activeBooking, ...rest } = slot;
  const consultation = activeBooking?.consultation;
  return {
    ...rest, _id: String(slot._id), doctor: String(slot.doctor),
    bookingId: activeBooking ? String(activeBooking._id) : null,
    patient: activeBooking ? String(activeBooking.user) : null,
    reason: activeBooking?.reason, bookedAt: activeBooking?.bookedAt,
    zoomMeeting: activeBooking?.zoomMeeting, sharedCase: activeBooking?.sharedCase,
    consultationStatus: consultation?.status, ...consultation, status: slot.status,
  };
}
