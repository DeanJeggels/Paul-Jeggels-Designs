// Board dimensions the way surfers write them: 6'0", 18 3/4", 2 5/16".

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** 72 -> 6'0" */
export function feetInches(inches) {
  const total = Math.round(inches);
  return `${Math.floor(total / 12)}'${total % 12}"`;
}

/** 18.75 -> 18 3/4", to the nearest 1/denom of an inch. */
export function inchFraction(value, denom = 16) {
  const sixteenths = Math.round(value * denom);
  const whole = Math.floor(sixteenths / denom);
  const num = sixteenths - whole * denom;
  if (!num) return `${whole}"`;
  const d = gcd(num, denom);
  return `${whole ? `${whole} ` : ''}${num / d}/${denom / d}"`;
}

/** 27.43 -> 27.4 */
export const litres = (v) => v.toFixed(1);

export const toCm = (inches) => inches * 2.54;

/** 6'0" x 18 3/4" x 2 5/16" */
export function dims(spec) {
  return `${feetInches(spec.length)} x ${inchFraction(spec.width)} x ${inchFraction(spec.thickness)}`;
}
