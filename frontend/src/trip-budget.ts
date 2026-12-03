import { cents, money } from './planner/model';
import { normalizeBudget } from './trips';

// This is a spending guide, not an itinerary cost estimate. Keep it derived
// from the same decimal-string budget; never write rounded daily values back.
export function budgetGuide(
  amount: string,
  currency: { code: string; minor_units?: number } | undefined,
  days: number | null,
) {
  const normalized = normalizeBudget(amount);
  if (!currency || normalized === null) return null;
  const minorUnits =
    currency.minor_units ??
    new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency.code }).resolvedOptions()
      .maximumFractionDigits;
  if (minorUnits === 0 && !normalized.endsWith('.00')) return null;
  const total = cents(normalized);
  const unit = minorUnits === 0 ? 100 : 1;
  const daily = days !== null && days > 0 ? Math.round(total / days / unit) * unit : null;
  return {
    total: money(total, currency.code),
    daily: daily === null ? null : money(daily, currency.code),
  };
}
