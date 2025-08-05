import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useNotification } from '../ui/NotificationSystem';
import { createInvitation, markInvitationPending, markInvitationSent } from '../../services/invitationService';
import { getEmailTemplates } from '../../services/emailTemplateService';
import { isValidEmail } from '../../utils/validation';

// Country codes data with flags using emoji and phone number format info
const COUNTRY_CODES = [
  { code: '1', country: 'US', flag: '🇺🇸', name: 'United States', format: '(XXX) XXX-XXXX', example: '(555) 123-4567' },
  { code: '1', country: 'CA', flag: '🇨🇦', name: 'Canada', format: '(XXX) XXX-XXXX', example: '(555) 123-4567' },
  { code: '44', country: 'GB', flag: '🇬🇧', name: 'United Kingdom', format: 'XXXX XXXXXX', example: '7911 123456' },
  { code: '61', country: 'AU', flag: '🇦🇺', name: 'Australia', format: 'XXX XXX XXX', example: '411 123 456' },
  { code: '64', country: 'NZ', flag: '🇳🇿', name: 'New Zealand', format: 'XX XXX XXXX', example: '21 123 4567' },
  { code: '81', country: 'JP', flag: '🇯🇵', name: 'Japan', format: 'XX XXXX XXXX', example: '90 1234 5678' },
  { code: '82', country: 'KR', flag: '🇰🇷', name: 'South Korea', format: 'XX XXXX XXXX', example: '10 1234 5678' },
  { code: '86', country: 'CN', flag: '🇨🇳', name: 'China', format: 'XXX XXXX XXXX', example: '131 2345 6789' },
  { code: '91', country: 'IN', flag: '🇮🇳', name: 'India', format: 'XXXXX XXXXX', example: '98765 43210' },
  { code: '33', country: 'FR', flag: '🇫🇷', name: 'France', format: 'X XX XX XX XX', example: '6 12 34 56 78' },
  { code: '49', country: 'DE', flag: '🇩🇪', name: 'Germany', format: 'XXXX XXXXXXX', example: '1512 3456789' },
  { code: '39', country: 'IT', flag: '🇮🇹', name: 'Italy', format: 'XXX XXX XXXX', example: '312 345 6789' },
  { code: '34', country: 'ES', flag: '🇪🇸', name: 'Spain', format: 'XXX XXX XXX', example: '612 345 678' },
  { code: '52', country: 'MX', flag: '🇲🇽', name: 'Mexico', format: 'XXX XXX XXXX', example: '222 345 6789' },
  { code: '55', country: 'BR', flag: '🇧🇷', name: 'Brazil', format: 'XX XXXXX XXXX', example: '11 98765 4321' },
  { code: '7', country: 'RU', flag: '🇷🇺', name: 'Russia', format: 'XXX XXX XXXX', example: '912 345 6789' },
  { code: '27', country: 'ZA', flag: '🇿🇦', name: 'South Africa', format: 'XX XXX XXXX', example: '71 234 5678' },
  { code: '971', country: 'AE', flag: '🇦🇪', name: 'UAE', format: 'XX XXX XXXX', example: '50 123 4567' },
  { code: '65', country: 'SG', flag: '🇸🇬', name: 'Singapore', format: 'XXXX XXXX', example: '8123 4567' },
  { code: '852', country: 'HK', flag: '🇭🇰', name: 'Hong Kong', format: 'XXXX XXXX', example: '9123 4567' },
].sort((a, b) => a.name.localeCompare(b.name)); // Sort alphabetically by country name

// Helper function to format phone number based on country format
const formatPhoneNumber = (number, format) => {
  // Remove all non-digit characters from the input
  const digits = number.replace(/\D/g, '');
  
  // If no digits, return empty string
  if (!digits) return '';
  
  // Replace X in format with digits
  let formatted = format;
  let digitIndex = 0;
  
  for (let i = 0; i < formatted.length && digitIndex < digits.length; i++) {
    if (formatted[i] === 'X') {
      formatted = formatted.substring(0, i) + digits[digitIndex] + formatted.substring(i + 1);
      digitIndex++;
    }
  }
  
  // Remove any remaining X placeholders
  formatted = formatted.replace(/X+/g, '');
  
  return formatted.trim();
};

const InviteClientModal = ({ isOpen, onClose, onInvitationSent, initialData = null }) => {
  const [email, setEmail] = useState('');
  const [clientName, setClientName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES.find(c => c.country === 'US')); // Default to US
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templates, setTemplates] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [currentInvitation, setCurrentInvitation] = useState(null);
  const [step, setStep] = useState('form'); // 'form' | 'confirm' | 'sent'
  const notification = useNotification();

  // Handle phone number changes with formatting
  const handlePhoneNumberChange = (e) => {
    const input = e.target.value;
    // Remove all formatting to get raw digits
    const digits = input.replace(/\D/g, '');
    // Format according to selected country's format
    const formatted = formatPhoneNumber(digits, selectedCountry.format);
    setPhoneNumber(formatted);
  };

  // Get the full international phone number
  const getFullPhoneNumber = () => {
    if (!phoneNumber) return '';
    const digits = phoneNumber.replace(/\D/g, '');
    return `+${selectedCountry.code}${digits}`;
  };

  // Validate phone number based on country format
  const isValidPhoneNumber = (phone, country) => {
    if (!phone) return false;
    const digits = phone.replace(/\D/g, '');
    const requiredLength = country.format.replace(/[^X]/g, '').length;
    return digits.length === requiredLength;
  };

  // Load templates when modal opens
  useEffect(() => {
    if (isOpen) {
      loadEmailTemplates();
    }
  }, [isOpen]);

  // Pre-populate form when initialData is provided
  useEffect(() => {
    if (initialData) {
      console.log('📝 Pre-populating form with initial data:', initialData);
      setEmail(initialData.email || '');
      setClientName(initialData.clientName || '');
      setPhoneNumber(initialData.phoneNumber || '');
      setSelectedTemplateId(initialData.templateId || '');
      
      // If we have a current invitation (resend case), set it up
      if (initialData.isResend && initialData.mailtoUrl) {
        setCurrentInvitation(initialData);
        setStep('confirm');
      }
    } else {
      // Reset form when no initial data
      setEmail('');
      setClientName('');
      setPhoneNumber('');
      setSelectedTemplateId('');
      setCurrentInvitation(null);
      setStep('form');
    }
  }, [initialData]);

  const loadEmailTemplates = async () => {
    try {
      setIsLoadingTemplates(true);
      console.log('📋 Loading email templates...');
      const templateList = await getEmailTemplates();
      console.log('📋 Loaded templates:', templateList);
      
      // Filter for client-invitation templates
      const invitationTemplates = templateList.filter(
        template => template.type === 'client-invitation' && template.isActive
      );
      console.log('📋 Filtered invitation templates:', invitationTemplates);
      
      setTemplates(invitationTemplates);
      
      // Auto-select the first template if available
      if (invitationTemplates.length > 0) {
        setSelectedTemplateId(invitationTemplates[0].id);
        console.log('📋 Auto-selected template:', invitationTemplates[0].id, invitationTemplates[0].name);
      }
    } catch (error) {
      console.error('❌ Error loading email templates:', error);
      // Continue with default behavior if templates can't be loaded
      setTemplates([]);
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  const resetForm = () => {
    if (initialData) {
      // Reset to initial data if provided
      setEmail(initialData.email || '');
      setClientName(initialData.clientName || '');
      
      // Handle phone number and country code from initial data
      if (initialData.phoneNumber) {
        // Extract country code from phone number if it starts with +
        const match = initialData.phoneNumber.match(/^\+(\d+)/);
        if (match) {
          const countryCode = match[1];
          // Find country by code
          const country = COUNTRY_CODES.find(c => c.code === countryCode) || COUNTRY_CODES.find(c => c.country === 'US');
          setSelectedCountry(country);
          
          // Format the remaining digits according to country format
          const digits = initialData.phoneNumber.replace(/^\+\d+/, '').replace(/\D/g, '');
          const formatted = formatPhoneNumber(digits, country.format);
          setPhoneNumber(formatted);
        } else {
          // If no country code, assume US and format accordingly
          const usCountry = COUNTRY_CODES.find(c => c.country === 'US');
          setSelectedCountry(usCountry);
          const formatted = formatPhoneNumber(initialData.phoneNumber.replace(/\D/g, ''), usCountry.format);
          setPhoneNumber(formatted);
        }
      } else {
        setPhoneNumber('');
      }
      
      setSelectedTemplateId(initialData.templateId || '');
    } else {
      // Reset to empty form
      setEmail('');
      setClientName('');
      setPhoneNumber('');
      setSelectedTemplateId('');
      // Reset to default country (US)
      setSelectedCountry(COUNTRY_CODES.find(c => c.country === 'US'));
    }
    setEmailError('');
    setPhoneError('');
    setCurrentInvitation(null);
    setStep('form');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const validateForm = () => {
    let isValid = true;
    let hasValidContactMethod = false;
    
    // Email validation
    if (email) {
      if (!isValidEmail(email)) {
        setEmailError('Please enter a valid email address');
        isValid = false;
      } else {
        setEmailError('');
        hasValidContactMethod = true;
      }
    } else {
      setEmailError('');
    }

    // Phone validation
    if (phoneNumber) {
      if (!isValidPhoneNumber(phoneNumber, selectedCountry)) {
        const requiredLength = selectedCountry.format.replace(/[^X]/g, '').length;
        setPhoneError(`Please enter a valid ${selectedCountry.name} phone number (${requiredLength} digits)`);
        isValid = false;
      } else {
        setPhoneError('');
        hasValidContactMethod = true;
      }
    } else {
      setPhoneError('');
    }

    // Check if at least one contact method is provided
    if (!hasValidContactMethod) {
      const errorMsg = 'At least one contact method (email or phone) is required';
      setEmailError(errorMsg);
      setPhoneError(errorMsg);
      isValid = false;
    }

    return isValid;
  };

  // This function is replaced by the one above that uses country-specific validation

  const handlePrepareEmail = async (e) => {
    e.preventDefault();
    console.log('🎯 InviteClientModal: handlePrepareEmail called', { email, clientName, selectedTemplateId });

    if (!validateForm()) {
      console.log('❌ InviteClientModal: Form validation failed');
      return;
    }

    console.log('✅ InviteClientModal: Form validation passed, preparing invitation...');

    setIsLoading(true);
    try {
      console.log('📧 InviteClientModal: Calling createInvitation...');
      const invitation = await createInvitation(email, clientName, selectedTemplateId, false, phoneNumber);
      console.log('✅ InviteClientModal: createInvitation successful:', {
        id: invitation.id,
        email: invitation.email,
        phoneNumber: invitation.phoneNumber,
        hasMailtoUrl: !!invitation.mailtoUrl,
        mailtoUrlLength: invitation.mailtoUrl?.length,
        emailSubject: invitation.emailSubject
      });
      
      // Validate that we have the required data
      console.log('🔍 Validating invitation data:', {
        hasMailtoUrl: !!invitation.mailtoUrl,
        hasEmailSubject: !!invitation.emailSubject,
        hasEmailBody: !!invitation.emailBody,
        emailSubject: invitation.emailSubject,
        emailBodyLength: invitation.emailBody?.length
      });

      if (!invitation.mailtoUrl) {
        console.error('❌ Missing mailto URL');
        throw new Error('Failed to generate email content. Please try again.');
      }

      if (!invitation.emailSubject || !invitation.emailBody) {
        console.error('❌ Missing email content:', {
          emailSubject: invitation.emailSubject,
          emailBody: invitation.emailBody
        });
        throw new Error('Email template rendering failed. Please check your template selection.');
      }

      setCurrentInvitation(invitation);
      setStep('confirm');
      notification.success({
        title: 'Email Ready to Send!',
        message: 'Your invitation has been prepared. Review the content and choose how to send it.',
        duration: 5000
      });
    } catch (error) {
      console.error('❌ Error preparing invitation:', error);
      
      // Enhanced error handling with specific user messages
      if (error.message?.includes('must be authenticated')) {
        notification.error({
          title: 'Authentication Required',
          message: 'Your session has expired. Please refresh the page and sign in again.',
          duration: 8000
        });
      } else if (error.message?.includes('invitation already exists')) {
        notification.warning({
          title: 'Invitation Already Exists',
          message: `You've already sent an invitation to ${email}. Would you like to resend it?`,
          duration: 0, // Make it persistent
          actions: [
            {
              label: 'Resend Invitation',
              onClick: async () => {
                try {
                  // Get the existing invitation
                  const existingInvitation = await createInvitation(email, clientName, selectedTemplateId, true);
                  
                  if (existingInvitation) {
                    setCurrentInvitation(existingInvitation);
                    setStep('confirm');
                    notification.success({
                      title: 'Invitation Retrieved',
                      message: 'You can now resend the invitation email.',
                      duration: 5000
                    });
                  }
                } catch (resendError) {
                  console.error('Error preparing resend:', resendError);
                  notification.error({
                    title: 'Resend Failed',
                    message: 'Unable to prepare the invitation for resending. Please try again.',
                    duration: 6000
                  });
                }
              }
            },
            {
              label: 'View History',
              onClick: () => {
                handleClose();
                // You could add navigation to invitations page here
              }
            }
          ]
        });
      } else if (error.message?.includes('template')) {
        notification.error({
          title: 'Template Issue',
          message: 'There was a problem with your email template. Try selecting a different template or create a new one.',
          duration: 8000
        });
      } else if (error.message?.includes('Failed to generate email content')) {
        notification.error({
          title: 'Email Preparation Failed',
          message: 'Unable to prepare your invitation email. Please check your connection and try again.',
          duration: 6000
        });
      } else {
        notification.error({
          title: 'Invitation Failed',
          message: error.message || 'Something went wrong while preparing your invitation. Please try again.',
          duration: 6000
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenEmailClient = async () => {
    if (currentInvitation?.mailtoUrl) {
      console.log('📧 Opening email client with URL:', {
        hasUrl: !!currentInvitation.mailtoUrl,
        urlLength: currentInvitation.mailtoUrl.length,
        urlPreview: currentInvitation.mailtoUrl.substring(0, 100) + '...'
      });
      
      try {
        // Mark invitation as pending before opening email client
        await markInvitationPending(currentInvitation.id);
        
        window.location.href = currentInvitation.mailtoUrl;
        
        // Show helpful message after a short delay
        setTimeout(() => {
          notification.info('Email client opened. Send the email and return here to confirm.');
        }, 2000);
      } catch (error) {
        console.error('❌ Error opening email client:', error);
        notification.error({
          title: 'Email Client Issue',
          message: 'Unable to open your email client automatically. Use the "Copy Content" button to manually copy and send the invitation.',
          duration: 8000
        });
      }
    } else {
      console.error('❌ No mailto URL available');
      notification.error({
        title: 'Content Missing',
        message: 'Email content is not available. Please go back and prepare the invitation again.',
        duration: 6000
      });
    }
  };

  const handleConfirmSent = async () => {
    if (currentInvitation) {
      try {
        await markInvitationSent(currentInvitation.id);
        notification.success(`Invitation to ${email} marked as sent!`);
        
        if (onInvitationSent) {
          onInvitationSent(currentInvitation);
        }
        
        handleClose();
      } catch (error) {
        console.error('Error marking invitation as sent:', error);
        notification.error('Failed to update invitation status');
      }
    }
  };

  const handleGoBack = () => {
    setStep('form');
    setCurrentInvitation(null);
  };

  const generateSmsUrl = (phoneNumber, message) => {
    // Get the full international number with country code
    const fullNumber = getFullPhoneNumber();
    
    // Create SMS URL - works on both iOS and Android
    const encodedMessage = encodeURIComponent(message);
    return `sms:${fullNumber}?body=${encodedMessage}`;
  };

  // Format phone number for display in table
  const formatPhoneForDisplay = (phoneNumber) => {
    if (!phoneNumber) return '';
    
    // Try to match international format
    const match = phoneNumber.match(/^\+(\d+)(\d+)$/);
    if (!match) return phoneNumber;
    
    const [_, countryCode, number] = match;
    const country = COUNTRY_CODES.find(c => c.code === countryCode);
    
    if (country) {
      return formatPhoneNumber(number, country.format);
    }
    
    // Fallback: just add spaces for readability
    return `+${countryCode} ${number.replace(/(\d{3})(?=\d)/g, '$1 ')}`;
  };

  const generateSmsMessage = (invitation) => {
    const invitationUrl = `${window.location.origin}/register?token=${invitation.token}`;
    const trainerName = invitation.trainerName || 'Your trainer';
    const clientName = invitation.clientName || 'there';
    
    return `Hi ${clientName}! ${trainerName} has invited you to join their personal training program through GymCRM.

Click here to create your account: ${invitationUrl}

This invitation expires in 48 hours. If you have questions, contact ${trainerName} directly.

Reply STOP to opt out.`;
  };

  const handleOpenSmsApp = async () => {
    if (currentInvitation && phoneNumber) {
      console.log('📱 Opening SMS app with phone:', phoneNumber);
      
      try {
        // Mark invitation as pending before opening SMS app
        await markInvitationPending(currentInvitation.id);
        
        const smsMessage = generateSmsMessage(currentInvitation);
        const smsUrl = generateSmsUrl(phoneNumber, smsMessage);
        
        console.log('📱 SMS URL generated:', {
          phone: phoneNumber,
          messageLength: smsMessage.length,
          urlLength: smsUrl.length
        });
        
        // Open SMS app
        window.location.href = smsUrl;
        
        // Show helpful message after a short delay
        setTimeout(() => {
          notification.info({
            title: 'SMS App Opened',
            message: 'Send the text message and return here to confirm.',
            duration: 5000
          });
        }, 2000);
      } catch (error) {
        console.error('❌ Error opening SMS app:', error);
        notification.error({
          title: 'SMS App Issue',
          message: 'Unable to open your messaging app automatically. Use the "Copy SMS" button to manually copy and send the invitation.',
          duration: 8000
        });
      }
    } else {
      notification.error({
        title: 'Phone Number Required',
        message: 'Please go back and enter a phone number to send SMS invitations.',
        duration: 6000
      });
    }
  };

  const handleCopySmsContent = async () => {
    if (currentInvitation) {
      try {
        // Mark invitation as pending when user copies SMS content
        await markInvitationPending(currentInvitation.id);
        
        const smsMessage = generateSmsMessage(currentInvitation);
        
        await navigator.clipboard.writeText(smsMessage);
        notification.success({
          title: 'SMS Content Copied!',
          message: 'Text message content is now in your clipboard. Paste it into your messaging app and send it.',
          duration: 6000
        });
      } catch (error) {
        console.error('❌ Error copying SMS to clipboard:', error);
        
        // Still mark as pending even if clipboard fails
        try {
          await markInvitationPending(currentInvitation.id);
        } catch (pendingError) {
          console.error('❌ Error marking as pending:', pendingError);
        }
        
        // Fallback: Show content in a text area for manual copying
        const textArea = document.createElement('textarea');
        textArea.value = generateSmsMessage(currentInvitation);
        document.body.appendChild(textArea);
        textArea.select();
        
        try {
          document.execCommand('copy');
          notification.success({
            title: 'SMS Content Copied!',
            message: 'Text message copied using fallback method. Send it and return here to confirm.',
            duration: 6000
          });
        } catch (fallbackError) {
          notification.error({
            title: 'Copy Failed',
            message: 'Unable to copy automatically. Please manually select and copy the SMS content from the preview above.',
            duration: 8000
          });
        }
        
        document.body.removeChild(textArea);
      }
    }
  };

  const handleCopyContent = async () => {
    if (currentInvitation) {
      try {
        // Mark invitation as pending when user copies content
        await markInvitationPending(currentInvitation.id);
        
        const emailContent = `To: ${email}
Subject: ${currentInvitation.emailSubject}

${currentInvitation.emailBody}`;

        await navigator.clipboard.writeText(emailContent);
        notification.success({
          title: 'Content Copied!',
          message: 'Invitation content is now in your clipboard. Paste it into your email client and send it.',
          duration: 6000
        });
      } catch (error) {
        console.error('❌ Error copying to clipboard:', error);
        
        // Still mark as pending even if clipboard fails
        try {
          await markInvitationPending(currentInvitation.id);
        } catch (pendingError) {
          console.error('❌ Error marking as pending:', pendingError);
        }
        
        // Fallback: Show content in a text area for manual copying
        const textArea = document.createElement('textarea');
        textArea.value = `To: ${email}\nSubject: ${currentInvitation.emailSubject}\n\n${currentInvitation.emailBody}`;
        document.body.appendChild(textArea);
        textArea.select();
        
        try {
          document.execCommand('copy');
          notification.success({
            title: 'Content Copied!',
            message: 'Email content copied using fallback method. Send it and return here to confirm.',
            duration: 6000
          });
        } catch (fallbackError) {
          notification.error({
            title: 'Copy Failed',
            message: 'Unable to copy automatically. Please manually select and copy the email content from the preview above.',
            duration: 8000
          });
        }
        
        document.body.removeChild(textArea);
      }
    }
  };

  console.log('InviteClientModal: Rendering modal', { isOpen, email, clientName, isLoading, step });

  // Render different content based on current step
  const renderModalContent = () => {
    switch (step) {
      case 'form':
        return (
          <form onSubmit={handlePrepareEmail} className="space-y-6">
            <div className="space-y-4">
                              <div className="space-y-1">
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@example.com"
                    label="Email Address"
                    error={emailError}
                  />
                  <p className="text-xs text-gray-500 ml-1">
                    Either email or phone number is required
                  </p>
                </div>

                <Input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Enter client's name"
                  label="Client Name (Optional)"
                />

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Phone Number
                  </label>
                  <div className="flex space-x-2">
                    <div className="w-48">
                      <select
                        value={selectedCountry.country}
                        onChange={(e) => {
                          const country = COUNTRY_CODES.find(c => c.country === e.target.value);
                          setSelectedCountry(country);
                          // Clear phone number when country changes to avoid format conflicts
                          setPhoneNumber('');
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        {COUNTRY_CODES.map((country) => (
                          <option key={`${country.country}-${country.code}`} value={country.country}>
                            {country.flag} {country.name} (+{country.code})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1">
                      <Input
                        type="tel"
                        value={phoneNumber}
                        onChange={handlePhoneNumberChange}
                        placeholder={selectedCountry.example}
                        error={phoneError}
                      />
                    </div>
                  </div>
                  <div className="mt-1 space-y-1">
                    <p className="text-xs text-gray-500 ml-1">
                      Format: {selectedCountry.format.replace(/X/g, '#')}
                    </p>
                    <p className="text-xs text-gray-500 ml-1">
                      Either email or phone number is required
                    </p>
                  </div>
                </div>

              {/* Email Template Selector */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-700">
                  Email Template
                </label>
                {isLoadingTemplates ? (
                  <div className="text-sm text-gray-500">Loading templates...</div>
                ) : templates.length > 0 ? (
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">Select a template</option>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="text-sm text-gray-500">
                    No invitation templates available. 
                    <span className="text-blue-600 ml-1">
                      Create one in Email Templates first.
                    </span>
                  </div>
                )}
              </div>

              {/* Template Preview */}
              {selectedTemplateId && (
                <div className="bg-gray-50 p-3 rounded-md">
                  <h4 className="text-sm font-medium text-gray-700 mb-2">Template Preview:</h4>
                  {(() => {
                    const selectedTemplate = templates.find(t => t.id === selectedTemplateId);
                    if (!selectedTemplate) return null;
                    
                    // Extract variables from template content
                    const extractVariables = (content) => {
                      if (!content) return [];
                      const matches = content.match(/\{\{(\w+)\}\}/g);
                      return matches ? [...new Set(matches.map(match => match.replace(/[{}]/g, '')))] : [];
                    };
                    
                    const subjectVars = extractVariables(selectedTemplate.subject);
                    const contentVars = extractVariables(selectedTemplate.textContent || selectedTemplate.htmlContent);
                    const allVariables = [...new Set([...subjectVars, ...contentVars])];
                    
                    return (
                      <div className="text-xs text-gray-600 space-y-1">
                        <p><strong>Subject:</strong> {selectedTemplate.subject}</p>
                        <p><strong>Variables used:</strong> {allVariables.length > 0 ? allVariables.join(', ') : 'No variables found'}</p>
                        <p><strong>Has text content:</strong> {selectedTemplate.textContent ? 'Yes' : 'No (will use HTML)'}</p>
                        <p><strong>Has HTML content:</strong> {selectedTemplate.htmlContent ? 'Yes' : 'No'}</p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
              <Button
                variant="ghost"
                onClick={handleClose}
                type="button"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                type="button"
                loading={isLoading}
                loadingText="Preparing..."
                onClick={handlePrepareEmail}
              >
                Prepare Invitation
              </Button>
            </div>
          </form>
        );

      case 'confirm':
        return (
          <div className="space-y-6">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100">
                <svg className="h-6 w-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="mt-2 text-lg font-medium text-gray-900">
                {currentInvitation?.isResend ? 'Ready to Resend!' : 'Email Prepared Successfully!'}
              </h3>
              <p className="mt-1 text-sm text-gray-500">
                {currentInvitation?.isResend ? (
                  <>The invitation email for <strong>{email}</strong> is ready to be resent.</>
                ) : (
                  <>The invitation email for <strong>{email}</strong> is ready to send.</>
                )}
              </p>
              {currentInvitation?.isResend && (
                <p className="mt-2 text-xs text-gray-500">
                  Previous invitation was sent on {' '}
                  {new Date(currentInvitation.lastSentAt).toLocaleDateString()} at{' '}
                  {new Date(currentInvitation.lastSentAt).toLocaleTimeString()}
                </p>
              )}
            </div>

            {/* Email Preview */}
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="text-sm font-medium text-gray-700 mb-2">Email Preview:</h4>
              <div className="text-sm space-y-2">
                <p><strong>To:</strong> {email}</p>
                <p><strong>Subject:</strong> {currentInvitation?.emailSubject}</p>
                <div className="mt-3 p-3 bg-white rounded border">
                  <p className="text-xs text-gray-600 mb-2">Message:</p>
                  <div className="text-xs text-gray-800 whitespace-pre-wrap max-h-32 overflow-y-auto">
                    {currentInvitation?.emailBody}
                  </div>
                </div>
              </div>
            </div>

            {/* SMS Preview - Show only if phone number is provided */}
            {phoneNumber && (
              <div className="bg-green-50 p-4 rounded-lg">
                <h4 className="text-sm font-medium text-gray-700 mb-2">SMS Preview:</h4>
                <div className="text-sm space-y-2">
                  <p><strong>To:</strong> {phoneNumber}</p>
                  <div className="mt-3 p-3 bg-white rounded border">
                    <p className="text-xs text-gray-600 mb-2">Text Message:</p>
                    <div className="text-xs text-gray-800 whitespace-pre-wrap max-h-32 overflow-y-auto">
                      {currentInvitation && generateSmsMessage(currentInvitation)}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="flex items-start">
                <div className="flex-shrink-0">
                  <svg className="h-5 w-5 text-blue-400" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="ml-3">
                  <h3 className="text-sm font-medium text-blue-800">
                    Next Steps:
                  </h3>
                  <div className="mt-2 text-sm text-blue-700">
                    <div className="space-y-3">
                      <div>
                        <p className="font-medium">📧 Email Option:</p>
                        <ol className="list-decimal list-inside space-y-1 ml-4">
                          <li>Click "Open Email Client" to launch your default email application</li>
                          <li>Send the email from your email client</li>
                          <li>Return here and click "I Sent the Invitation" to confirm</li>
                        </ol>
                      </div>
                      {phoneNumber && (
                        <div>
                          <p className="font-medium">📱 SMS Option:</p>
                          <ol className="list-decimal list-inside space-y-1 ml-4">
                            <li>Click "Open SMS App" to launch your default messaging application</li>
                            <li>Send the text message from your messaging app</li>
                            <li>Return here and click "I Sent the Invitation" to confirm</li>
                          </ol>
                        </div>
                      )}
                    </div>
                    <p className="mt-2 text-xs">
                      <strong>Alternative:</strong> Use the "Copy" buttons to manually copy and send the content through your preferred apps.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-between space-x-3 pt-4 border-t border-gray-200">
              <Button
                variant="ghost"
                onClick={handleGoBack}
                type="button"
              >
                ← Back to Edit
              </Button>
              <div className="flex flex-wrap gap-2">
                {/* Email buttons */}
                <Button
                  variant="outline"
                  onClick={handleOpenEmailClient}
                  type="button"
                >
                  📧 Open Email Client
                </Button>
                <Button
                  variant="outline"
                  onClick={handleCopyContent}
                  type="button"
                >
                  📋 Copy Email
                </Button>
                
                {/* SMS buttons - Show only if phone number is provided */}
                {phoneNumber && (
                  <>
                    <Button
                      variant="outline"
                      onClick={handleOpenSmsApp}
                      type="button"
                      className="border-green-300 text-green-700 hover:bg-green-50"
                    >
                      📱 Open SMS App
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleCopySmsContent}
                      type="button"
                      className="border-green-300 text-green-700 hover:bg-green-50"
                    >
                      📋 Copy SMS
                    </Button>
                  </>
                )}
                
                <Button
                  variant="primary"
                  onClick={handleConfirmSent}
                  type="button"
                >
                  ✓ I Sent the Invitation
                </Button>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <Modal 
      isOpen={isOpen} 
      onClose={handleClose} 
      title={step === 'form' ? 'Invite New Client' : `${currentInvitation?.isResend ? 'Resend' : 'Send'} Invitation Email`}
    >
      {renderModalContent()}
    </Modal>
  );
};

export default InviteClientModal; 