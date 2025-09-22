const { validatePhoneNumber, toE164 } = require('../utils/phoneValidation');

/**
 * Middleware for validating phone numbers in request bodies
 * Ensures phone numbers are valid and converts them to E.164 format
 */

/**
 * Validate phone number field in request body
 * @param {string} fieldName - Name of the field containing the phone number
 * @param {boolean} required - Whether the field is required
 * @returns {Function} Express middleware function
 */
const validatePhoneField = (fieldName = 'phoneNumber', required = true) => {
  return (req, res, next) => {
    try {
      const phoneNumber = req.body[fieldName];
      
      // Check if field is required
      if (required && (!phoneNumber || phoneNumber.trim() === '')) {
        return res.status(400).json({
          error: 'Phone number is required',
          field: fieldName
        });
      }
      
      // If not required and no value, skip validation
      if (!required && (!phoneNumber || phoneNumber.trim() === '')) {
        return next();
      }
      
      // Validate the phone number
      const validation = validatePhoneNumber(phoneNumber.trim());
      
      if (!validation.isValid) {
        return res.status(400).json({
          error: 'Invalid phone number format',
          details: validation.error,
          field: fieldName,
          suggestions: {
            format: 'Use international format (e.g., +1234567890)',
            examples: ['+1234567890', '+44123456789', '+61412345678']
          }
        });
      }
      
      // Convert to E.164 format and store in request
      req.body[fieldName] = validation.formatted;
      req.body[`${fieldName}Metadata`] = validation.metadata;
      
      next();
    } catch (error) {
      console.error('Phone validation middleware error:', error);
      return res.status(500).json({
        error: 'Internal server error during phone validation'
      });
    }
  };
};

/**
 * Validate multiple phone number fields
 * @param {Array} fields - Array of field names to validate
 * @returns {Function} Express middleware function
 */
const validateMultiplePhoneFields = (fields) => {
  return (req, res, next) => {
    try {
      const errors = [];
      const validatedFields = {};
      
      fields.forEach(field => {
        const phoneNumber = req.body[field];
        
        if (phoneNumber && phoneNumber.trim() !== '') {
          const validation = validatePhoneNumber(phoneNumber.trim());
          
          if (!validation.isValid) {
            errors.push({
              field,
              error: validation.error
            });
          } else {
            validatedFields[field] = validation.formatted;
            validatedFields[`${field}Metadata`] = validation.metadata;
          }
        }
      });
      
      if (errors.length > 0) {
        return res.status(400).json({
          error: 'Phone number validation failed',
          details: errors
        });
      }
      
      // Update request body with validated phone numbers
      Object.assign(req.body, validatedFields);
      
      next();
    } catch (error) {
      console.error('Multiple phone validation middleware error:', error);
      return res.status(500).json({
        error: 'Internal server error during phone validation'
      });
    }
  };
};

/**
 * Validate phone number in query parameters
 * @param {string} paramName - Name of the query parameter
 * @returns {Function} Express middleware function
 */
const validatePhoneQueryParam = (paramName = 'phone') => {
  return (req, res, next) => {
    try {
      const phoneNumber = req.query[paramName];
      
      if (!phoneNumber) {
        return next();
      }
      
      const validation = validatePhoneNumber(phoneNumber.trim());
      
      if (!validation.isValid) {
        return res.status(400).json({
          error: 'Invalid phone number in query parameter',
          details: validation.error,
          param: paramName
        });
      }
      
      // Store validated phone number in request
      req.query[paramName] = validation.formatted;
      req.query[`${paramName}Metadata`] = validation.metadata;
      
      next();
    } catch (error) {
      console.error('Phone query validation middleware error:', error);
      return res.status(500).json({
        error: 'Internal server error during phone validation'
      });
    }
  };
};

module.exports = {
  validatePhoneField,
  validateMultiplePhoneFields,
  validatePhoneQueryParam
};

