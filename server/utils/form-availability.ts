// Dates are inclusive, including forms stored with an end date at midnight.
export function availableOn(date: Date) {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setHours(23, 59, 59, 999)
  return { startDate: { lte: end }, OR: [{ endDate: null }, { endDate: { gte: start } }] }
}
