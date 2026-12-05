import { useEffect, useState } from 'react';

/**
 * Delays updating the returned value until `delay` ms after the last change,
 * clearing immediately when reset to an empty string.
 */
export function useDebounce(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    if (value === '') {
      setDebouncedValue('');
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => window.clearTimeout(timerId);
  }, [value, delay]);

  return debouncedValue;
}
