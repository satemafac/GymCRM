const { parsePhoneNumber, isValidPhoneNumber, AsYouType } = require('libphonenumber-js');

/**
 * Phone number validation and formatting utilities
 * Uses Google's libphonenumber library for robust international phone number handling
 */

/**
 * Parse and validate a phone number
 * @param {string} phoneNumber - The phone number to validate
 * @param {string} countryCode - Optional country code (e.g., 'US', 'GB')
 * @returns {Object} Validation result with isValid, formatted, and metadata
 */
const validatePhoneNumber = (phoneNumber, countryCode = null) => {
  try {
    // Remove any non-digit characters except + for initial parsing
    const cleanNumber = phoneNumber.replace(/[^\d+]/g, '');
    
    if (!cleanNumber || cleanNumber.length < 7) {
      return {
        isValid: false,
        error: 'Phone number too short',
        formatted: null,
        metadata: null
      };
    }

    // Try to parse the phone number
    const parsed = parsePhoneNumber(cleanNumber, countryCode);
    
    if (!parsed || !isValidPhoneNumber(cleanNumber, countryCode)) {
      return {
        isValid: false,
        error: 'Invalid phone number format',
        formatted: null,
        metadata: null
      };
    }

    // Get E.164 format (international format with +)
    const e164Format = parsed.format('E.164');
    
    // Extract metadata
    const metadata = {
      countryCode: parsed.country,
      countryCallingCode: parsed.countryCallingCode,
      nationalNumber: parsed.nationalNumber,
      type: parsed.getType(),
      isValid: parsed.isValid(),
      isPossible: parsed.isPossible()
    };

    return {
      isValid: true,
      error: null,
      formatted: e164Format,
      metadata
    };
  } catch (error) {
    return {
      isValid: false,
      error: `Validation error: ${error.message}`,
      formatted: null,
      metadata: null
    };
  }
};

/**
 * Format a phone number as user types (for real-time validation)
 * @param {string} phoneNumber - The phone number being typed
 * @param {string} countryCode - Optional country code
 * @returns {string} Formatted phone number
 */
const formatAsYouType = (phoneNumber, countryCode = null) => {
  try {
    const formatter = new AsYouType(countryCode);
    return formatter.input(phoneNumber);
  } catch (error) {
    return phoneNumber; // Return original if formatting fails
  }
};

/**
 * Convert phone number to E.164 format for storage
 * @param {string} phoneNumber - The phone number to convert
 * @param {string} countryCode - Optional country code
 * @returns {string|null} E.164 formatted phone number or null if invalid
 */
const toE164 = (phoneNumber, countryCode = null) => {
  const validation = validatePhoneNumber(phoneNumber, countryCode);
  return validation.isValid ? validation.formatted : null;
};

/**
 * Check if a phone number is mobile (best guess)
 * @param {string} phoneNumber - The phone number to check
 * @param {string} countryCode - Optional country code
 * @returns {boolean} True if likely mobile
 */
const isMobile = (phoneNumber, countryCode = null) => {
  try {
    const parsed = parsePhoneNumber(phoneNumber, countryCode);
    if (!parsed) return false;
    
    const type = parsed.getType();
    return type === 'MOBILE' || type === 'FIXED_LINE_OR_MOBILE';
  } catch (error) {
    return false;
  }
};

/**
 * Get country information for a phone number
 * @param {string} phoneNumber - The phone number
 * @param {string} countryCode - Optional country code
 * @returns {Object|null} Country information or null if invalid
 */
const getCountryInfo = (phoneNumber, countryCode = null) => {
  try {
    const parsed = parsePhoneNumber(phoneNumber, countryCode);
    if (!parsed) return null;
    
    return {
      country: parsed.country,
      countryCallingCode: parsed.countryCallingCode,
      nationalNumber: parsed.nationalNumber
    };
  } catch (error) {
    return null;
  }
};

/**
 * Validate phone number for SMS compatibility
 * @param {string} phoneNumber - The phone number to validate
 * @param {string} countryCode - Optional country code
 * @returns {Object} SMS validation result
 */
const validateForSMS = (phoneNumber, countryCode = null) => {
  const validation = validatePhoneNumber(phoneNumber, countryCode);
  
  if (!validation.isValid) {
    return {
      ...validation,
      smsCompatible: false
    };
  }

  // Check if it's likely mobile (SMS compatible)
  const smsCompatible = isMobile(phoneNumber, countryCode);
  
  return {
    ...validation,
    smsCompatible
  };
};

module.exports = {
  validatePhoneNumber,
  formatAsYouType,
  toE164,
  isMobile,
  getCountryInfo,
  validateForSMS
};

