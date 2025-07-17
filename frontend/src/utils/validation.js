// Validation utilities for form inputs and data

// Email validation
export const isValidEmail = (email) => {
  if (!email || typeof email !== 'string') {
    return false;
  }
  
  // Basic email regex pattern
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

// Phone number validation
export const isValidPhone = (phone) => {
  if (!phone || typeof phone !== 'string') {
    return false;
  }
  
  // Remove all non-digit characters
  const cleaned = phone.replace(/\D/g, '');
  
  // Check if it's a valid US phone number (10 digits)
  return cleaned.length === 10 || cleaned.length === 11;
};

// Password validation
export const isValidPassword = (password) => {
  if (!password || typeof password !== 'string') {
    return false;
  }
  
  // At least 8 characters, one uppercase, one lowercase, one number
  const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
  return passwordRegex.test(password);
};

// Name validation
export const isValidName = (name) => {
  if (!name || typeof name !== 'string') {
    return false;
  }
  
  // Name should be at least 2 characters and contain only letters, spaces, hyphens, and apostrophes
  const nameRegex = /^[a-zA-Z\s\-']{2,}$/;
  return nameRegex.test(name.trim());
};

// Required field validation
export const isRequired = (value) => {
  if (value === null || value === undefined) {
    return false;
  }
  
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  
  return true;
};

// Date validation
export const isValidDate = (date) => {
  if (!date) return false;
  
  const dateObj = new Date(date);
  return dateObj instanceof Date && !isNaN(dateObj);
};

// Age validation (must be at least 16 years old)
export const isValidAge = (birthDate) => {
  if (!isValidDate(birthDate)) return false;
  
  const today = new Date();
  const birth = new Date(birthDate);
  const age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    return age - 1 >= 16;
  }
  
  return age >= 16;
};

// URL validation
export const isValidUrl = (url) => {
  if (!url || typeof url !== 'string') {
    return false;
  }
  
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
};

// Postal code validation (US format)
export const isValidPostalCode = (postalCode) => {
  if (!postalCode || typeof postalCode !== 'string') {
    return false;
  }
  
  // US ZIP code format (5 digits or 5+4 format)
  const zipRegex = /^\d{5}(-\d{4})?$/;
  return zipRegex.test(postalCode.trim());
};

// Credit card validation (basic Luhn algorithm)
export const isValidCreditCard = (cardNumber) => {
  if (!cardNumber || typeof cardNumber !== 'string') {
    return false;
  }
  
  // Remove spaces and non-digit characters
  const cleaned = cardNumber.replace(/\D/g, '');
  
  // Check length (13-19 digits for most cards)
  if (cleaned.length < 13 || cleaned.length > 19) {
    return false;
  }
  
  // Luhn algorithm
  let sum = 0;
  let shouldDouble = false;
  
  for (let i = cleaned.length - 1; i >= 0; i--) {
    let digit = parseInt(cleaned[i]);
    
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  
  return sum % 10 === 0;
};

// Validation error messages
export const validationMessages = {
  required: 'This field is required',
  email: 'Please enter a valid email address',
  phone: 'Please enter a valid phone number',
  password: 'Password must be at least 8 characters with uppercase, lowercase, and number',
  name: 'Name must be at least 2 characters and contain only letters',
  date: 'Please enter a valid date',
  age: 'You must be at least 16 years old',
  url: 'Please enter a valid URL',
  postalCode: 'Please enter a valid postal code',
  creditCard: 'Please enter a valid credit card number'
};

// Validation result helper
export const createValidationResult = (isValid, message = '') => ({
  isValid,
  message: isValid ? '' : message
});

// Validate form field
export const validateField = (value, rules = []) => {
  for (const rule of rules) {
    const result = rule(value);
    if (!result.isValid) {
      return result;
    }
  }
  return createValidationResult(true);
};

// Common validation rules
export const validationRules = {
  required: (value) => createValidationResult(
    isRequired(value),
    validationMessages.required
  ),
  
  email: (value) => createValidationResult(
    !value || isValidEmail(value),
    validationMessages.email
  ),
  
  phone: (value) => createValidationResult(
    !value || isValidPhone(value),
    validationMessages.phone
  ),
  
  password: (value) => createValidationResult(
    !value || isValidPassword(value),
    validationMessages.password
  ),
  
  name: (value) => createValidationResult(
    !value || isValidName(value),
    validationMessages.name
  ),
  
  date: (value) => createValidationResult(
    !value || isValidDate(value),
    validationMessages.date
  ),
  
  age: (value) => createValidationResult(
    !value || isValidAge(value),
    validationMessages.age
  ),
  
  url: (value) => createValidationResult(
    !value || isValidUrl(value),
    validationMessages.url
  ),
  
  postalCode: (value) => createValidationResult(
    !value || isValidPostalCode(value),
    validationMessages.postalCode
  ),
  
  creditCard: (value) => createValidationResult(
    !value || isValidCreditCard(value),
    validationMessages.creditCard
  )
};

export default {
  isValidEmail,
  isValidPhone,
  isValidPassword,
  isValidName,
  isRequired,
  isValidDate,
  isValidAge,
  isValidUrl,
  isValidPostalCode,
  isValidCreditCard,
  validationMessages,
  createValidationResult,
  validateField,
  validationRules
};