import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useNotification } from '../components/ui/NotificationSystem';
import { EyeIcon, EyeSlashIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { validateInvitation, updateInvitationStatus } from '../services/invitationService';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../config/firebase';
import clientService from '../services/clientService';
import { isValidEmail, isValidPassword, isValidName } from '../utils/validation';

const InvitationRegistration = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const notification = useNotification();

  const [invitation, setInvitation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    phone: '',
  });

  const [formErrors, setFormErrors] = useState({});

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setError('Invalid invitation link');
      setIsLoading(false);
      return;
    }

    validateInvitation(token)
      .then((validInvitation) => {
        setInvitation(validInvitation);
        setFormData(prev => ({
          ...prev,
          email: validInvitation.email
        }));
      })
      .catch((err) => {
        setError(err.message);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [searchParams]);

  const validateForm = () => {
    const errors = {};

    if (!isValidEmail(formData.email)) {
      errors.email = 'Please enter a valid email address';
    }

    if (!isValidPassword(formData.password)) {
      errors.password = 'Password must be at least 8 characters with numbers and letters';
    }

    if (formData.password !== formData.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }

    if (!isValidName(formData.firstName)) {
      errors.firstName = 'First name is required';
    }

    if (!isValidName(formData.lastName)) {
      errors.lastName = 'Last name is required';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsLoading(true);
    try {
      // Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      );

      // Create client profile
      await clientService.createClient({
        uid: userCredential.user.uid,
        email: formData.email,
        name: `${formData.firstName} ${formData.lastName}`,
        phone: formData.phone,
      }, invitation.invitedBy);

      // Update invitation status
      await updateInvitationStatus(invitation.id, 'accepted', userCredential.user.uid);

      notification.success('Registration successful! Welcome to GymCRM!');

      // Navigate to client dashboard
      navigate('/client/dashboard');
    } catch (error) {
      console.error('Registration error:', error);
      notification.error(error.message || 'Registration failed');
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Validating invitation...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full mx-auto">
          <div className="bg-white rounded-lg shadow-lg p-8 text-center">
            <ExclamationTriangleIcon className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-gray-900 mb-2">Invalid Invitation</h2>
            <p className="text-gray-600 mb-6">{error}</p>
            <Button
              onClick={() => {
                const currentUrl = new URL(window.location);
                currentUrl.searchParams.set('skipInvite', 'true');
                window.location.href = currentUrl.toString();
              }}
              variant="primary"
              className="w-full"
            >
              Register Without Invitation
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold text-gray-900">Complete Your Registration</h2>
          <p className="mt-2 text-sm text-gray-600">Create your account to get started with GymCRM</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <div className="space-y-4">
            <Input
              type="email"
              value={formData.email}
              label="Email"
              required
              disabled
              className="bg-gray-100"
              error={formErrors.email}
            />

            <div className="space-y-1">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="block w-full pr-10 rounded-lg border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                  required
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 pr-3 flex items-center"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeSlashIcon className="h-5 w-5 text-gray-400" />
                  ) : (
                    <EyeIcon className="h-5 w-5 text-gray-400" />
                  )}
                </button>
              </div>
              {formErrors.password && (
                <p className="mt-2 text-sm text-red-600" role="alert">
                  {formErrors.password}
                </p>
              )}
            </div>

            <Input
              type="password"
              value={formData.confirmPassword}
              onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
              label="Confirm Password"
              required
              error={formErrors.confirmPassword}
            />

            <Input
              value={formData.firstName}
              onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
              label="First Name"
              required
              error={formErrors.firstName}
            />

            <Input
              value={formData.lastName}
              onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              label="Last Name"
              required
              error={formErrors.lastName}
            />

            <Input
              type="tel"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              label="Phone Number (Optional)"
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            loading={isLoading}
            loadingText="Creating Account..."
          >
            Complete Registration
          </Button>
        </form>
      </div>
    </div>
  );
};

export default InvitationRegistration; 