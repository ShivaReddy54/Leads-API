import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { InvalidInputError } from '../domain/errors.js';

/**
 * Normalizes any messy North-American phone input to E.164 (+14165550182).
 * Canadian and US numbers are not reliably distinguishable by area code,
 * so any valid NANP number is accepted (documented assumption).
 *
 * @throws InvalidInputError (422) when the number is invalid or not NANP.
 */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const parsed = parsePhoneNumberFromString(trimmed, 'CA');

  if (parsed === undefined || !parsed.isValid()) {
    throw new InvalidInputError('Phone is not a valid phone number', [
      { field: 'phone', issue: `"${trimmed}" is not a valid phone number` },
    ]);
  }

  if (parsed.countryCallingCode !== '1') {
    throw new InvalidInputError('Only North American (+1) phone numbers are accepted', [
      { field: 'phone', issue: `"${trimmed}" is not a North American (+1) number` },
    ]);
  }

  return parsed.number;
}
