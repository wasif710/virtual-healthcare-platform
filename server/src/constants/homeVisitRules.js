export function homeVisitFeeMinor() {
  const pkr = Number(process.env.HOME_VISIT_FEE_PKR ?? 0);
  if (!Number.isInteger(pkr) || pkr < 0 || pkr > 100000) {
    throw new Error('HOME_VISIT_FEE_PKR must be a whole amount between 0 and 100000.');
  }
  return pkr * 100;
}
