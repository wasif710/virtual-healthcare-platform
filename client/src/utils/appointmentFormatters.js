const dateTimeFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const moneyFormatter = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  maximumFractionDigits: 0,
});

export function formatAppointmentTime(value) {
  return dateTimeFormatter.format(new Date(value));
}

export function formatConsultationFee(value) {
  return moneyFormatter.format(value);
}

export function formatSpecialty(value) {
  return value.replaceAll('-', ' ');
}