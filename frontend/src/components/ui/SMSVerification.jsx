import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';
import smsVerificationService from '../../services/smsVerificationService';
import PhoneInput from './PhoneInput';

const SMSVerification = ({
  onVerificationComplete,
  onVerificationCancel,
  initialPhoneNumber = '',
  showCancelButton = true,
  className = '',
  title = 'Verify Phone Number',
  description = 'Enter your phone number to receive a verification code via SMS'
}) => {
  const [step, setStep] = useState('phone'); // 'phone', 'code', 'success'
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber);
  const [phoneValidation, setPhoneValidation] = useState({
    isValid: false,
    error: null,
    formatted: null
  });
  const [verificationCode, setVerificationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [canResend, setCanResend] = useState(false);

  const timerRef = useRef(null);
  const codeInputRef = useRef(null);

  // Timer effect for countdown
  useEffect(() => {
    if (step === 'code' && timeRemaining > 0) {
      timerRef.current = setInterval(() => {
        setTimeRemaining(prev => {
          if (prev <= 1000) {
            setCanResend(true);
            return 0;
          }
          return prev - 1000;
        });
      }, 1000);

      return () => {
        if (timerRef.current) {
          clearInterval(timerRef.current);
        }
      };
    }
  }, [step, timeRemaining]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  // Handle phone number validation
  const handlePhoneValidation = (validation) => {
    setPhoneValidation(validation);
    setError(null);
  };

  // Handle phone number change
  const handlePhoneChange = (phone) => {
    setPhoneNumber(phone);
    setError(null);
  };

  // Send verification code
  const handleSendCode = async () => {
    if (!phoneValidation.isValid) {
      setError('Please enter a valid phone number');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const result = await smsVerificationService.sendVerificationCode(phoneValidation.formatted);
      
      // Set timer for 10 minutes
      setTimeRemaining(10 * 60 * 1000);
      setCanResend(false);
      
      // Move to code entry step
      setStep('code');
      
      // Focus on code input
      setTimeout(() => {
        codeInputRef.current?.focus();
      }, 100);
      
    } catch (err) {
      setError(err.message || 'Failed to send verification code');
    } finally {
      setLoading(false);
    }
  };

  // Verify code
  const handleVerifyCode = async () => {
    if (!verificationCode.trim() || verificationCode.length !== 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const currentVerification = smsVerificationService.getCurrentVerification();
      if (!currentVerification) {
        throw new Error('No active verification session found');
      }

      const result = await smsVerificationService.verifyCode(
        currentVerification.phoneNumber,
        currentVerification.verificationId,
        verificationCode
      );

      // Move to success step
      setStep('success');
      
      // Call completion callback
      if (onVerificationComplete) {
        onVerificationComplete(result);
      }

    } catch (err) {
      setError(err.message || 'Failed to verify code');
    } finally {
      setLoading(false);
    }
  };

  // Resend code
  const handleResendCode = async () => {
    try {
      setLoading(true);
      setError(null);

      await smsVerificationService.resendCode(phoneValidation.formatted);
      
      // Reset timer
      setTimeRemaining(10 * 60 * 1000);
      setCanResend(false);
      
      // Clear previous code
      setVerificationCode('');
      
      // Focus on code input
      codeInputRef.current?.focus();
      
    } catch (err) {
      setError(err.message || 'Failed to resend code');
    } finally {
      setLoading(false);
    }
  };

  // Cancel verification
  const handleCancel = async () => {
    try {
      if (smsVerificationService.getCurrentVerification()) {
        await smsVerificationService.cancelVerification(phoneValidation.formatted);
      }
    } catch (err) {
      console.error('Error cancelling verification:', err);
    }

    // Reset state
    setStep('phone');
    setPhoneNumber('');
    setVerificationCode('');
    setError(null);
    setTimeRemaining(0);
    setCanResend(false);

    // Call cancel callback
    if (onVerificationCancel) {
      onVerificationCancel();
    }
  };

  // Format time remaining
  const formatTimeRemaining = () => {
    const minutes = Math.floor(timeRemaining / 60000);
    const seconds = Math.floor((timeRemaining % 60000) / 1000);
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Handle code input change
  const handleCodeChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 6);
    setVerificationCode(value);
    setError(null);

    // Auto-submit when 6 digits are entered
    if (value.length === 6) {
      handleVerifyCode();
    }
  };

  // Handle key press in code input
  const handleCodeKeyPress = (e) => {
    if (e.key === 'Enter' && verificationCode.length === 6) {
      handleVerifyCode();
    }
  };

  return (
    <div className={`bg-white rounded-lg shadow-lg p-6 max-w-md mx-auto ${className}`}>
      {/* Header */}
      <div className="text-center mb-6">
        <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-blue-100 mb-4">
          <PhoneIcon className="h-6 w-6 text-blue-600" />
        </div>
        <h3 className="text-lg font-medium text-gray-900 mb-2">{title}</h3>
        <p className="text-sm text-gray-600">{description}</p>
      </div>

      {/* Phone Number Step */}
      {step === 'phone' && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Phone Number <span className="text-red-500">*</span>
            </label>
            <PhoneInput
              value={phoneNumber}
              onChange={handlePhoneChange}
              onValidationChange={handlePhoneValidation}
              placeholder="Enter your phone number"
              required={true}
              showValidation={true}
              country="us"
            />
          </div>

          {error && (
            <div className="flex items-center space-x-2 text-red-600 text-sm">
              <ExclamationCircleIcon className="h-4 w-4" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex space-x-3">
            {showCancelButton && (
              <button
                onClick={handleCancel}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              onClick={handleSendCode}
              disabled={!phoneValidation.isValid || loading}
              className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <div className="flex items-center justify-center">
                  <ArrowPathIcon className="h-4 w-4 animate-spin mr-2" />
                  Sending...
                </div>
              ) : (
                'Send Code'
              )}
            </button>
          </div>
        </div>
      )}

      {/* Code Entry Step */}
      {step === 'code' && (
        <div className="space-y-4">
          <div className="text-center">
            <p className="text-sm text-gray-600 mb-2">
              We've sent a 6-digit code to
            </p>
            <p className="font-medium text-gray-900">{phoneValidation.formatted}</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Verification Code <span className="text-red-500">*</span>
            </label>
            <input
              ref={codeInputRef}
              type="text"
              value={verificationCode}
              onChange={handleCodeChange}
              onKeyPress={handleCodeKeyPress}
              placeholder="Enter 6-digit code"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-center text-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              maxLength={6}
              autoComplete="one-time-code"
            />
          </div>

          {/* Timer and Resend */}
          <div className="text-center space-y-2">
            {timeRemaining > 0 ? (
              <p className="text-sm text-gray-500">
                Code expires in <span className="font-mono">{formatTimeRemaining()}</span>
              </p>
            ) : (
              <p className="text-sm text-gray-500">Code has expired</p>
            )}
            
            <button
              onClick={handleResendCode}
              disabled={!canResend || loading}
              className="text-sm text-blue-600 hover:text-blue-800 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Sending...' : 'Resend Code'}
            </button>
          </div>

          {error && (
            <div className="flex items-center space-x-2 text-red-600 text-sm">
              <ExclamationCircleIcon className="h-4 w-4" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex space-x-3">
            <button
              onClick={handleCancel}
              className="flex-1 px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleVerifyCode}
              disabled={verificationCode.length !== 6 || loading}
              className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <div className="flex items-center justify-center">
                  <ArrowPathIcon className="h-4 w-4 animate-spin mr-2" />
                  Verifying...
                </div>
              ) : (
                'Verify Code'
              )}
            </button>
          </div>
        </div>
      )}

      {/* Success Step */}
      {step === 'success' && (
        <div className="text-center space-y-4">
          <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100">
            <CheckCircleIcon className="h-6 w-6 text-green-600" />
          </div>
          <h4 className="text-lg font-medium text-gray-900">Phone Number Verified!</h4>
          <p className="text-sm text-gray-600">
            Your phone number {phoneValidation.formatted} has been successfully verified.
          </p>
          <button
            onClick={handleCancel}
            className="w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors"
          >
            Continue
          </button>
        </div>
      )}
    </div>
  );
};

export default SMSVerification;

