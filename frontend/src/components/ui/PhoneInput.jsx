import React, { useState, useEffect, useRef } from 'react';
import PhoneInput2 from 'react-phone-input-2';
import 'react-phone-input-2/lib/style.css';
import { validatePhoneNumber, formatAsYouType } from '../../utils/phoneValidation';

/**
 * Phone input component with validation and formatting
 * Integrates with libphonenumber-js for robust international phone number handling
 */
const PhoneInput = ({
  value = '',
  onChange,
  onValidationChange,
  placeholder = 'Enter phone number',
  disabled = false,
  required = false,
  error = null,
  className = '',
  country = 'us',
  preferredCountries = ['us', 'ca', 'gb'],
  enableSearch = true,
  searchPlaceholder = 'Search country...',
  autoFormat = true,
  showValidation = true,
  ...props
}) => {
  const [inputValue, setInputValue] = useState(value);
  const [validationState, setValidationState] = useState({
    isValid: false,
    error: null,
    formatted: null,
    metadata: null
  });
  const [isFocused, setIsFocused] = useState(false);
  const phoneInputRef = useRef(null);

  // Update internal state when value prop changes
  useEffect(() => {
    setInputValue(value);
    if (value) {
      handleValidation(value, country?.toUpperCase());
    }
  }, [value, country]);

  // Validate phone number and update validation state
  const handleValidation = (phoneNumber, countryCode = null) => {
    if (!phoneNumber || phoneNumber.trim() === '') {
      const newValidationState = {
        isValid: !required,
        error: required ? 'Phone number is required' : null,
        formatted: null,
        metadata: null
      };
      setValidationState(newValidationState);
      onValidationChange?.(newValidationState);
      return;
    }

    try {
      const validation = validatePhoneNumber(phoneNumber, countryCode);
      setValidationState(validation);
      onValidationChange?.(validation);
    } catch (error) {
      const newValidationState = {
        isValid: false,
        error: `Validation error: ${error.message}`,
        formatted: null,
        metadata: null
      };
      setValidationState(newValidationState);
      onValidationChange?.(newValidationState);
    }
  };

  // Handle phone number change
  const handleChange = (phoneNumber, countryData) => {
    // Convert country code to uppercase for libphonenumber-js compatibility
    const countryCode = countryData?.countryCode?.toUpperCase();
    const formattedNumber = autoFormat ? formatAsYouType(phoneNumber, countryCode) : phoneNumber;
    
    setInputValue(formattedNumber);
    handleValidation(formattedNumber, countryCode);
    
    // Call parent onChange if provided
    if (onChange) {
      onChange(formattedNumber, countryData);
    }
  };

  // Handle input focus
  const handleFocus = () => {
    setIsFocused(true);
  };

  // Handle input blur
  const handleBlur = () => {
    setIsFocused(false);
    // Final validation on blur
    handleValidation(inputValue, country?.toUpperCase());
  };

  // Get validation status for styling
  const getValidationStatus = () => {
    if (error) return 'error';
    if (validationState.error && inputValue) return 'error';
    if (validationState.isValid && inputValue) return 'success';
    if (isFocused) return 'focused';
    return 'default';
  };

  // Get validation message
  const getValidationMessage = () => {
    if (error) return error;
    if (validationState.error && inputValue) return validationState.error;
    if (validationState.isValid && inputValue) return 'Valid phone number';
    return '';
  };

  // Get validation icon
  const getValidationIcon = () => {
    const status = getValidationStatus();
    
    switch (status) {
      case 'success':
        return (
          <svg className="w-4 h-4 text-green-500" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
          </svg>
        );
      case 'error':
        return (
          <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
        );
      default:
        return null;
    }
  };

  // Get container classes based on validation status
  const getContainerClasses = () => {
    const baseClasses = 'relative';
    const status = getValidationStatus();
    
    let statusClasses = '';
    switch (status) {
      case 'success':
        statusClasses = 'ring-2 ring-green-500 border-green-500';
        break;
      case 'error':
        statusClasses = 'ring-2 ring-red-500 border-red-500';
        break;
      case 'focused':
        statusClasses = 'ring-2 ring-blue-500 border-blue-500';
        break;
      default:
        statusClasses = 'border-gray-300';
    }
    
    return `${baseClasses} ${statusClasses} ${className}`;
  };

  return (
    <div className={getContainerClasses()}>
      <PhoneInput2
        ref={phoneInputRef}
        country={country}
        preferredCountries={preferredCountries}
        value={inputValue}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        disabled={disabled}
        enableSearch={enableSearch}
        searchPlaceholder={searchPlaceholder}
        placeholder={placeholder}
        inputClass="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-0 focus:border-transparent"
        buttonClass="border border-gray-300 rounded-l-md focus:outline-none focus:ring-0 focus:border-transparent"
        containerClass="flex"
        dropdownClass="z-50"
        {...props}
      />
      
      {/* Validation message */}
      {showValidation && getValidationMessage() && (
        <div className={`mt-1 text-sm flex items-center space-x-1 ${
          getValidationStatus() === 'success' ? 'text-green-600' : 'text-red-600'
        }`}>
          {getValidationIcon()}
          <span>{getValidationMessage()}</span>
        </div>
      )}
      
      {/* Phone number metadata */}
      {validationState.isValid && validationState.metadata && (
        <div className="mt-1 text-xs text-gray-500">
          {validationState.metadata.country && (
            <span className="mr-2">Country: {validationState.metadata.country.toUpperCase()}</span>
          )}
          {validationState.metadata.type && (
            <span className="mr-2">Type: {validationState.metadata.type}</span>
          )}
          {validationState.formatted && (
            <span>Format: {validationState.formatted}</span>
          )}
        </div>
      )}
    </div>
  );
};

export default PhoneInput;


