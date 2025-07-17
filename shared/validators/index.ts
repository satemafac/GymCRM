// shared/validators/index.ts
// Data validation functions for all GymCRM data models

import {
  User,
  ClientProfile,
  Session,
  Invoice,
  MessageLog,
  UserRole,
  SessionStatus,
  SessionMode,
  InvoiceStatus,
  PaymentMethod,
  MessageType,
  MessageStatus,
  NotificationPreference,
  ContactInfo,
  BillingPreferences,
  HealthInfo,
  SessionPricing,
  SessionLocation,
  InvoiceLineItem,
  PaymentInfo,
  MessageRecipient,
  Timestamp
} from '../types/index.js';

// ===== VALIDATION RESULT TYPES =====

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings?: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
  severity: 'error' | 'warning';
}

export interface ValidationWarning {
  field: string;
  message: string;
  code: string;
}

// ===== UTILITY VALIDATION FUNCTIONS =====

/**
 * Validates email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validates phone number format (US format)
 */
export function isValidPhoneNumber(phone: string): boolean {
  const phoneRegex = /^\+?1?[-.\s]?\(?[0-9]{3}\)?[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}$/;
  return phoneRegex.test(phone);
}

/**
 * Validates that a string is not empty or whitespace-only
 */
export function isNonEmptyString(value: string): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Validates that a number is positive
 */
export function isPositiveNumber(value: number): boolean {
  return typeof value === 'number' && value > 0 && !isNaN(value);
}

/**
 * Validates that a number is non-negative
 */
export function isNonNegativeNumber(value: number): boolean {
  return typeof value === 'number' && value >= 0 && !isNaN(value);
}

/**
 * Validates timestamp
 */
export function isValidTimestamp(timestamp: Timestamp): boolean {
  if (timestamp instanceof Date) {
    return !isNaN(timestamp.getTime());
  }
  if (typeof timestamp === 'object' && timestamp !== null) {
    return typeof timestamp.seconds === 'number' && typeof timestamp.nanoseconds === 'number';
  }
  return false;
}

/**
 * Validates that a date is in the future
 */
export function isFutureDate(timestamp: Timestamp): boolean {
  if (!isValidTimestamp(timestamp)) return false;
  
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp.seconds * 1000);
  return date.getTime() > Date.now();
}

/**
 * Validates that a date is in the past
 */
export function isPastDate(timestamp: Timestamp): boolean {
  if (!isValidTimestamp(timestamp)) return false;
  
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp.seconds * 1000);
  return date.getTime() < Date.now();
}

/**
 * Validates array of strings
 */
export function isValidStringArray(arr: string[]): boolean {
  return Array.isArray(arr) && arr.every(item => typeof item === 'string');
}

// ===== CONTACT INFO VALIDATION =====

export function validateContactInfo(contactInfo: ContactInfo): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(contactInfo.firstName)) {
    errors.push({
      field: 'firstName',
      message: 'First name is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(contactInfo.lastName)) {
    errors.push({
      field: 'lastName',
      message: 'Last name is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(contactInfo.email)) {
    errors.push({
      field: 'email',
      message: 'Email is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  } else if (!isValidEmail(contactInfo.email)) {
    errors.push({
      field: 'email',
      message: 'Invalid email format',
      code: 'INVALID_EMAIL',
      severity: 'error'
    });
  }

  // Optional phone validation
  if (contactInfo.phone && !isValidPhoneNumber(contactInfo.phone)) {
    errors.push({
      field: 'phone',
      message: 'Invalid phone number format',
      code: 'INVALID_PHONE',
      severity: 'error'
    });
  }

  // Address validation
  if (contactInfo.address) {
    const address = contactInfo.address;
    if (!isNonEmptyString(address.street)) {
      errors.push({
        field: 'address.street',
        message: 'Street address is required when address is provided',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
    if (!isNonEmptyString(address.city)) {
      errors.push({
        field: 'address.city',
        message: 'City is required when address is provided',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
    if (!isNonEmptyString(address.state)) {
      errors.push({
        field: 'address.state',
        message: 'State is required when address is provided',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
    if (!isNonEmptyString(address.zipCode)) {
      errors.push({
        field: 'address.zipCode',
        message: 'ZIP code is required when address is provided',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== USER VALIDATION =====

export function validateUser(user: User): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(user.uid)) {
    errors.push({
      field: 'uid',
      message: 'User UID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(user.email)) {
    errors.push({
      field: 'email',
      message: 'Email is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  } else if (!isValidEmail(user.email)) {
    errors.push({
      field: 'email',
      message: 'Invalid email format',
      code: 'INVALID_EMAIL',
      severity: 'error'
    });
  }

  // Role validation
  if (!Object.values(UserRole).includes(user.role)) {
    errors.push({
      field: 'role',
      message: 'Invalid user role',
      code: 'INVALID_ENUM',
      severity: 'error'
    });
  }

  // Profile validation
  const profileValidation = validateContactInfo(user.profile);
  if (!profileValidation.isValid) {
    errors.push(...profileValidation.errors.map(error => ({
      ...error,
      field: `profile.${error.field}`
    })));
  }

  // Auth metadata validation
  if (user.authMetadata) {
    const authMeta = user.authMetadata;
    if (!['active', 'suspended', 'deactivated'].includes(authMeta.accountStatus)) {
      errors.push({
        field: 'authMetadata.accountStatus',
        message: 'Invalid account status',
        code: 'INVALID_ENUM',
        severity: 'error'
      });
    }
  }

  // Preferences validation
  if (user.preferences) {
    const prefs = user.preferences;
    if (!Object.values(NotificationPreference).includes(prefs.notifications)) {
      errors.push({
        field: 'preferences.notifications',
        message: 'Invalid notification preference',
        code: 'INVALID_ENUM',
        severity: 'error'
      });
    }
  }

  // Metadata validation
  if (!isValidTimestamp(user.createdAt)) {
    errors.push({
      field: 'createdAt',
      message: 'Invalid created timestamp',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  if (!isValidTimestamp(user.updatedAt)) {
    errors.push({
      field: 'updatedAt',
      message: 'Invalid updated timestamp',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== CLIENT PROFILE VALIDATION =====

export function validateClientProfile(profile: ClientProfile): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(profile.userId)) {
    errors.push({
      field: 'userId',
      message: 'User ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(profile.trainerId)) {
    errors.push({
      field: 'trainerId',
      message: 'Trainer ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  // Contact info validation
  const contactValidation = validateContactInfo(profile.contactInfo);
  if (!contactValidation.isValid) {
    errors.push(...contactValidation.errors.map(error => ({
      ...error,
      field: `contactInfo.${error.field}`
    })));
  }

  // Health info validation
  if (profile.healthInfo) {
    const health = profile.healthInfo;
    if (health.height && !isPositiveNumber(health.height)) {
      errors.push({
        field: 'healthInfo.height',
        message: 'Height must be a positive number',
        code: 'INVALID_NUMBER',
        severity: 'error'
      });
    }
    if (health.weight && !isPositiveNumber(health.weight)) {
      errors.push({
        field: 'healthInfo.weight',
        message: 'Weight must be a positive number',
        code: 'INVALID_NUMBER',
        severity: 'error'
      });
    }
    if (health.emergencyContact && !isValidPhoneNumber(health.emergencyContact.phone)) {
      errors.push({
        field: 'healthInfo.emergencyContact.phone',
        message: 'Invalid emergency contact phone number',
        code: 'INVALID_PHONE',
        severity: 'error'
      });
    }
  }

  // Billing preferences validation
  if (profile.billingPreferences) {
    const billing = profile.billingPreferences;
    if (!Object.values(PaymentMethod).includes(billing.preferredPaymentMethod)) {
      errors.push({
        field: 'billingPreferences.preferredPaymentMethod',
        message: 'Invalid payment method',
        code: 'INVALID_ENUM',
        severity: 'error'
      });
    }
  }

  // Status validation
  if (!['active', 'inactive', 'suspended'].includes(profile.status)) {
    errors.push({
      field: 'status',
      message: 'Invalid client status',
      code: 'INVALID_ENUM',
      severity: 'error'
    });
  }

  // Join date validation
  if (!isValidTimestamp(profile.joinDate)) {
    errors.push({
      field: 'joinDate',
      message: 'Invalid join date',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== SESSION VALIDATION =====

export function validateSession(session: Session): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(session.trainerId)) {
    errors.push({
      field: 'trainerId',
      message: 'Trainer ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(session.clientId)) {
    errors.push({
      field: 'clientId',
      message: 'Client ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(session.title)) {
    errors.push({
      field: 'title',
      message: 'Session title is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  // Date validation
  if (!isValidTimestamp(session.scheduledDate)) {
    errors.push({
      field: 'scheduledDate',
      message: 'Invalid scheduled date',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  if (!isValidTimestamp(session.scheduledTime)) {
    errors.push({
      field: 'scheduledTime',
      message: 'Invalid scheduled time',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  // Duration validation
  if (!isPositiveNumber(session.duration)) {
    errors.push({
      field: 'duration',
      message: 'Duration must be a positive number',
      code: 'INVALID_NUMBER',
      severity: 'error'
    });
  }

  // Status validation
  if (!Object.values(SessionStatus).includes(session.status)) {
    errors.push({
      field: 'status',
      message: 'Invalid session status',
      code: 'INVALID_ENUM',
      severity: 'error'
    });
  }

  // Location validation
  if (session.location) {
    const location = session.location;
    if (!Object.values(SessionMode).includes(location.mode)) {
      errors.push({
        field: 'location.mode',
        message: 'Invalid session mode',
        code: 'INVALID_ENUM',
        severity: 'error'
      });
    }
    if (location.mode === SessionMode.ZOOM && !location.zoomLink) {
      errors.push({
        field: 'location.zoomLink',
        message: 'Zoom link is required for virtual sessions',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
  }

  // Pricing validation
  if (session.pricing) {
    const pricing = session.pricing;
    if (!isPositiveNumber(pricing.baseRate)) {
      errors.push({
        field: 'pricing.baseRate',
        message: 'Base rate must be a positive number',
        code: 'INVALID_NUMBER',
        severity: 'error'
      });
    }
    if (!isPositiveNumber(pricing.totalCost)) {
      errors.push({
        field: 'pricing.totalCost',
        message: 'Total cost must be a positive number',
        code: 'INVALID_NUMBER',
        severity: 'error'
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== INVOICE VALIDATION =====

export function validateInvoice(invoice: Invoice): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(invoice.invoiceNumber)) {
    errors.push({
      field: 'invoiceNumber',
      message: 'Invoice number is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(invoice.trainerId)) {
    errors.push({
      field: 'trainerId',
      message: 'Trainer ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(invoice.clientId)) {
    errors.push({
      field: 'clientId',
      message: 'Client ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  // Date validation
  if (!isValidTimestamp(invoice.issueDate)) {
    errors.push({
      field: 'issueDate',
      message: 'Invalid issue date',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  if (!isValidTimestamp(invoice.dueDate)) {
    errors.push({
      field: 'dueDate',
      message: 'Invalid due date',
      code: 'INVALID_TIMESTAMP',
      severity: 'error'
    });
  }

  // Status validation
  if (!Object.values(InvoiceStatus).includes(invoice.status)) {
    errors.push({
      field: 'status',
      message: 'Invalid invoice status',
      code: 'INVALID_ENUM',
      severity: 'error'
    });
  }

  // Line items validation
  if (!Array.isArray(invoice.lineItems) || invoice.lineItems.length === 0) {
    errors.push({
      field: 'lineItems',
      message: 'At least one line item is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  } else {
    invoice.lineItems.forEach((item, index) => {
      if (!isNonEmptyString(item.description)) {
        errors.push({
          field: `lineItems[${index}].description`,
          message: 'Line item description is required',
          code: 'REQUIRED_FIELD',
          severity: 'error'
        });
      }
      if (!isPositiveNumber(item.quantity)) {
        errors.push({
          field: `lineItems[${index}].quantity`,
          message: 'Quantity must be a positive number',
          code: 'INVALID_NUMBER',
          severity: 'error'
        });
      }
      if (!isPositiveNumber(item.unitPrice)) {
        errors.push({
          field: `lineItems[${index}].unitPrice`,
          message: 'Unit price must be a positive number',
          code: 'INVALID_NUMBER',
          severity: 'error'
        });
      }
    });
  }

  // Amount validation
  if (!isNonNegativeNumber(invoice.subtotal)) {
    errors.push({
      field: 'subtotal',
      message: 'Subtotal must be a non-negative number',
      code: 'INVALID_NUMBER',
      severity: 'error'
    });
  }

  if (!isNonNegativeNumber(invoice.totalAmount)) {
    errors.push({
      field: 'totalAmount',
      message: 'Total amount must be a non-negative number',
      code: 'INVALID_NUMBER',
      severity: 'error'
    });
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== MESSAGE LOG VALIDATION =====

export function validateMessageLog(messageLog: MessageLog): ValidationResult {
  const errors: ValidationError[] = [];

  // Required fields
  if (!isNonEmptyString(messageLog.senderId)) {
    errors.push({
      field: 'senderId',
      message: 'Sender ID is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  if (!Object.values(MessageType).includes(messageLog.type)) {
    errors.push({
      field: 'type',
      message: 'Invalid message type',
      code: 'INVALID_ENUM',
      severity: 'error'
    });
  }

  if (!isNonEmptyString(messageLog.content)) {
    errors.push({
      field: 'content',
      message: 'Message content is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  }

  // Email-specific validation
  if (messageLog.type === MessageType.EMAIL) {
    if (!messageLog.subject || !isNonEmptyString(messageLog.subject)) {
      errors.push({
        field: 'subject',
        message: 'Subject is required for email messages',
        code: 'REQUIRED_FIELD',
        severity: 'error'
      });
    }
  }

  // Recipients validation
  if (!Array.isArray(messageLog.recipients) || messageLog.recipients.length === 0) {
    errors.push({
      field: 'recipients',
      message: 'At least one recipient is required',
      code: 'REQUIRED_FIELD',
      severity: 'error'
    });
  } else {
    messageLog.recipients.forEach((recipient, index) => {
      if (!isNonEmptyString(recipient.userId)) {
        errors.push({
          field: `recipients[${index}].userId`,
          message: 'Recipient user ID is required',
          code: 'REQUIRED_FIELD',
          severity: 'error'
        });
      }
      if (!Object.values(MessageStatus).includes(recipient.deliveryStatus)) {
        errors.push({
          field: `recipients[${index}].deliveryStatus`,
          message: 'Invalid delivery status',
          code: 'INVALID_ENUM',
          severity: 'error'
        });
      }
    });
  }

  // Count validation
  if (!isNonNegativeNumber(messageLog.totalRecipients)) {
    errors.push({
      field: 'totalRecipients',
      message: 'Total recipients must be a non-negative number',
      code: 'INVALID_NUMBER',
      severity: 'error'
    });
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

// ===== COMPREHENSIVE VALIDATION FUNCTION =====

export function validateDocument(documentType: string, document: any): ValidationResult {
  switch (documentType) {
    case 'user':
      return validateUser(document as User);
    case 'clientProfile':
      return validateClientProfile(document as ClientProfile);
    case 'session':
      return validateSession(document as Session);
    case 'invoice':
      return validateInvoice(document as Invoice);
    case 'messageLog':
      return validateMessageLog(document as MessageLog);
    default:
      return {
        isValid: false,
        errors: [{
          field: 'documentType',
          message: `Unknown document type: ${documentType}`,
          code: 'UNKNOWN_DOCUMENT_TYPE',
          severity: 'error'
        }]
      };
  }
}

// ===== VALIDATION UTILITIES =====

/**
 * Combines multiple validation results
 */
export function combineValidationResults(results: ValidationResult[]): ValidationResult {
  const allErrors = results.flatMap(result => result.errors);
  const allWarnings = results.flatMap(result => result.warnings || []);
  
  return {
    isValid: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings
  };
}

/**
 * Formats validation errors for display
 */
export function formatValidationErrors(result: ValidationResult): string {
  if (result.isValid) return 'Valid';
  
  return result.errors
    .map(error => `${error.field}: ${error.message}`)
    .join(', ');
}

/**
 * Checks if validation result has specific error code
 */
export function hasErrorCode(result: ValidationResult, code: string): boolean {
  return result.errors.some(error => error.code === code);
} 