import { parsePhoneNumber, isValidPhoneNumber, AsYouType } from 'libphonenumber-js';

/**
 * Frontend phone number validation and formatting utilities
 * Uses Google's libphonenumber library for robust international phone number handling
 */

/**
 * Parse and validate a phone number
 * @param {string} phoneNumber - The phone number to validate
 * @param {string} countryCode - Optional country code (e.g., 'US', 'GB')
 * @returns {Object} Validation result with isValid, formatted, and metadata
 */
export const validatePhoneNumber = (phoneNumber, countryCode = null) => {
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
export const formatAsYouType = (phoneNumber, countryCode = null) => {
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
export const toE164 = (phoneNumber, countryCode = null) => {
  const validation = validatePhoneNumber(phoneNumber, countryCode);
  return validation.isValid ? validation.formatted : null;
};

/**
 * Check if a phone number is mobile (best guess)
 * @param {string} phoneNumber - The phone number to check
 * @param {string} countryCode - Optional country code
 * @returns {boolean} True if likely mobile
 */
export const isMobile = (phoneNumber, countryCode = null) => {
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
export const getCountryInfo = (phoneNumber, countryCode = null) => {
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
export const validateForSMS = (phoneNumber, countryCode = null) => {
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

/**
 * Format phone number for display
 * @param {string} phoneNumber - The phone number to format
 * @param {string} format - Format type ('national', 'international', 'E.164')
 * @param {string} countryCode - Optional country code
 * @returns {string} Formatted phone number
 */
export const formatPhoneNumber = (phoneNumber, format = 'national', countryCode = null) => {
  try {
    const parsed = parsePhoneNumber(phoneNumber, countryCode);
    if (!parsed) return phoneNumber;
    
    switch (format) {
      case 'national':
        return parsed.formatNational();
      case 'international':
        return parsed.formatInternational();
      case 'E.164':
        return parsed.format('E.164');
      default:
        return parsed.formatNational();
    }
  } catch (error) {
    return phoneNumber;
  }
};

/**
 * Get phone number type description
 * @param {string} phoneNumber - The phone number
 * @param {string} countryCode - Optional country code
 * @returns {string} Phone number type description
 */
export const getPhoneNumberType = (phoneNumber, countryCode = null) => {
  try {
    const parsed = parsePhoneNumber(phoneNumber, countryCode);
    if (!parsed) return 'Unknown';
    
    const type = parsed.getType();
    const typeMap = {
      'MOBILE': 'Mobile',
      'FIXED_LINE': 'Landline',
      'FIXED_LINE_OR_MOBILE': 'Mobile or Landline',
      'TOLL_FREE': 'Toll Free',
      'PREMIUM_RATE': 'Premium Rate',
      'SHARED_COST': 'Shared Cost',
      'VOIP': 'VoIP',
      'PERSONAL_NUMBER': 'Personal Number',
      'PAGER': 'Pager',
      'UAN': 'Universal Access Number',
      'VOICEMAIL': 'Voicemail',
      'UNKNOWN': 'Unknown'
    };
    
    return typeMap[type] || type;
  } catch (error) {
    return 'Unknown';
  }
};

/**
 * Check if phone number is valid for a specific country
 * @param {string} phoneNumber - The phone number to check
 * @param {string} countryCode - Country code to validate against
 * @returns {boolean} True if valid for the specified country
 */
export const isValidForCountry = (phoneNumber, countryCode) => {
  try {
    return isValidPhoneNumber(phoneNumber, countryCode);
  } catch (error) {
    return false;
  }
};

/**
 * Get all supported countries
 * @returns {Array} Array of country objects with code and name
 */
export const getSupportedCountries = () => {
  // This would typically come from a library or API
  // For now, return common countries
  return [
    { code: 'US', name: 'United States', dialCode: '+1' },
    { code: 'CA', name: 'Canada', dialCode: '+1' },
    { code: 'GB', name: 'United Kingdom', dialCode: '+44' },
    { code: 'AU', name: 'Australia', dialCode: '+61' },
    { code: 'DE', name: 'Germany', dialCode: '+49' },
    { code: 'FR', name: 'France', dialCode: '+33' },
    { code: 'IT', name: 'Italy', dialCode: '+39' },
    { code: 'ES', name: 'Spain', dialCode: '+34' },
    { code: 'JP', name: 'Japan', dialCode: '+81' },
    { code: 'CN', name: 'China', dialCode: '+86' },
    { code: 'IN', name: 'India', dialCode: '+91' },
    { code: 'BR', name: 'Brazil', dialCode: '+55' },
    { code: 'MX', name: 'Mexico', dialCode: '+52' },
    { code: 'RU', name: 'Russia', dialCode: '+7' },
    { code: 'KR', name: 'South Korea', dialCode: '+82' }
  ];
};

