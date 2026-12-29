export function localToday(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function todayRange() {
  const date = new Date();
  const through = localToday(date);
  date.setDate(date.getDate() - 1);
  return { from: localToday(date), through };
}

export function todayWithoutTime() {
  return localToday() + 'T';
}
