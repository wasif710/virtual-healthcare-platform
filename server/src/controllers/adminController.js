import User from '../models/User.js';
import DoctorProfile from '../models/DoctorProfile.js';

export async function getAdminOverview(req, res) {
  const [statusCounts, doctorAccounts, administratorAccounts] =
    await Promise.all([
      User.aggregate([
        {
          $group: {
            _id: '$accountStatus',
            count: { $sum: 1 },
          },
        },
      ]),
      DoctorProfile.countDocuments({ status: 'approved' }),
      User.countDocuments({ roles: 'admin' }),
    ]);

  const accounts = {
    total: 0,
    active: 0,
    suspended: 0,
    unclassified: 0,
    doctors: doctorAccounts,
    administrators: administratorAccounts,
  };

  for (const group of statusCounts) {
    accounts.total += group.count;

    if (group._id === 'active') {
      accounts.active += group.count;
    } else if (group._id === 'suspended') {
      accounts.suspended += group.count;
    } else {
      accounts.unclassified += group.count;
    }
  }

  return res.status(200).json({
    success: true,
    data: { accounts },
  });
}