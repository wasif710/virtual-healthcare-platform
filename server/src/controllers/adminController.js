import { getSystemReport } from '../services/adminWorkspaceService.js';
import { accountCounts } from '../services/accountStore.js';
import { doctorStatusCounts } from '../services/doctorProfileStore.js';

export async function getAdminOverview(req, res) {
  const [statusCounts, doctorAccounts] = await Promise.all([
    accountCounts(),
    doctorStatusCounts().then((counts) => counts.approved ?? 0),
  ]);

  const accounts = {
    total: 0,
    active: 0,
    suspended: 0,
    unclassified: 0,
    doctors: doctorAccounts,
    administrators: 0,
  };

  for (const group of statusCounts) {
    accounts.total += group.count;
    accounts.administrators += group.admins;

    if (group.status === 'active') {
      accounts.active += group.count;
    } else if (group.status === 'suspended') {
      accounts.suspended += group.count;
    } else {
      accounts.unclassified += group.count;
    }
  }

  return res.status(200).json({
    success: true,
    data: { accounts, operations: await getSystemReport(req.user) },
  });
}