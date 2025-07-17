import React, { forwardRef } from 'react';
import { cn } from '../../design-system/utils';

// Base Input component
export const Input = forwardRef(({ 
  className, 
  error, 
  disabled, 
  label, 
  description, 
  required, 
  ...props 
}, ref) => {
  const id = props.id || props.name || 'input';
  
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-2">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={cn(
          'block w-full rounded-lg border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm transition-colors',
          error && 'border-red-300 focus:border-red-500 focus:ring-red-500',
          disabled && 'bg-gray-50 text-gray-500 cursor-not-allowed',
          className
        )}
        disabled={disabled}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={description ? `${id}-description` : undefined}
        {...props}
      />
      {description && (
        <p id={`${id}-description`} className="mt-2 text-sm text-gray-500">
          {description}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

Input.displayName = 'Input';

// Textarea component
export const Textarea = forwardRef(({ 
  className, 
  error, 
  disabled, 
  label, 
  description, 
  required, 
  rows = 4,
  ...props 
}, ref) => {
  const id = props.id || props.name || 'textarea';
  
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-2">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        className={cn(
          'block w-full rounded-lg border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm transition-colors resize-y',
          error && 'border-red-300 focus:border-red-500 focus:ring-red-500',
          disabled && 'bg-gray-50 text-gray-500 cursor-not-allowed',
          className
        )}
        disabled={disabled}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={description ? `${id}-description` : undefined}
        {...props}
      />
      {description && (
        <p id={`${id}-description`} className="mt-2 text-sm text-gray-500">
          {description}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

Textarea.displayName = 'Textarea';

// Select component
export const Select = forwardRef(({ 
  className, 
  error, 
  disabled, 
  label, 
  description, 
  required, 
  children,
  placeholder,
  ...props 
}, ref) => {
  const id = props.id || props.name || 'select';
  
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-2">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}
      <select
        ref={ref}
        id={id}
        className={cn(
          'block w-full rounded-lg border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm transition-colors',
          error && 'border-red-300 focus:border-red-500 focus:ring-red-500',
          disabled && 'bg-gray-50 text-gray-500 cursor-not-allowed',
          className
        )}
        disabled={disabled}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={description ? `${id}-description` : undefined}
        {...props}
      >
        {placeholder && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {children}
      </select>
      {description && (
        <p id={`${id}-description`} className="mt-2 text-sm text-gray-500">
          {description}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

Select.displayName = 'Select';

// SearchInput component
export const SearchInput = forwardRef(({ 
  className, 
  onSearch, 
  ...props 
}, ref) => {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && onSearch) {
      onSearch(e.target.value);
    }
  };

  return (
    <div className="relative">
      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
        <svg 
          className="h-5 w-5 text-gray-400" 
          fill="none" 
          stroke="currentColor" 
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path 
            strokeLinecap="round" 
            strokeLinejoin="round" 
            strokeWidth={2} 
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" 
          />
        </svg>
      </div>
      <Input
        ref={ref}
        className={cn('pl-10', className)}
        onKeyDown={handleKeyDown}
        {...props}
      />
    </div>
  );
});

SearchInput.displayName = 'SearchInput'; 