import React, { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Link, useNavigate } from 'react-router-dom'
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline'
import { useAuth } from '../../contexts/AuthContext'
import toast from 'react-hot-toast'

// Enhanced validation schema with better phone and email validation
const schema = yup.object().shape({
  firstName: yup
    .string()
    .required('First name is required')
    .min(2, 'First name must be at least 2 characters')
    .max(50, 'First name cannot exceed 50 characters')
    .matches(/^[a-zA-Z\s'-]+$/, 'First name can only contain letters, spaces, hyphens, and apostrophes'),
  lastName: yup
    .string()
    .required('Last name is required')
    .min(2, 'Last name must be at least 2 characters')
    .max(50, 'Last name cannot exceed 50 characters')
    .matches(/^[a-zA-Z\s'-]+$/, 'Last name can only contain letters, spaces, hyphens, and apostrophes'),
  email: yup
    .string()
    .required('Email is required')
    .email('Please enter a valid email address')
    .matches(
      /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
      'Please enter a valid email address'
    )
    .max(254, 'Email address is too long'),
  phone: yup
    .string()
    .required('Phone number is required')
    .test('phone-validation', 'Please enter a valid phone number', function(value) {
      if (!value) return false
      
      // Remove all non-digit characters except +
      const cleaned = value.replace(/[^\d+]/g, '')
      
      // Check for various phone formats
      const formats = [
        /^\+1[2-9]\d{9}$/, // US/Canada: +1XXXXXXXXXX
        /^\+44[1-9]\d{8,9}$/, // UK: +44XXXXXXXXX
        /^\+33[1-9]\d{8}$/, // France: +33XXXXXXXXX
        /^\+49[1-9]\d{10,11}$/, // Germany: +49XXXXXXXXXXX
        /^\+86[1-9]\d{10}$/, // China: +86XXXXXXXXXXX
        /^\+81[1-9]\d{9,10}$/, // Japan: +81XXXXXXXXXX
        /^\+91[6-9]\d{9}$/, // India: +91XXXXXXXXXX
        /^\+61[2-9]\d{8}$/, // Australia: +61XXXXXXXXX
        /^\+55[1-9]\d{10}$/, // Brazil: +55XXXXXXXXXXX
        /^\+7[3-9]\d{9}$/, // Russia: +7XXXXXXXXXX
        /^[2-9]\d{9}$/, // US without country code: XXXXXXXXXX
        /^\(\d{3}\)\s?\d{3}-\d{4}$/, // US format: (XXX) XXX-XXXX
        /^\d{3}[-.]?\d{3}[-.]?\d{4}$/, // US format: XXX-XXX-XXXX or XXX.XXX.XXXX
      ]
      
      return formats.some(format => format.test(cleaned)) || formats.some(format => format.test(value))
    }),
  password: yup
    .string()
    .required('Password is required')
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters')
    .matches(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/,
      'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
    ),
  confirmPassword: yup
    .string()
    .required('Please confirm your password')
    .oneOf([yup.ref('password')], 'Passwords must match'),
  businessName: yup
    .string()
    .required('Business name is required')
    .min(2, 'Business name must be at least 2 characters')
    .max(100, 'Business name cannot exceed 100 characters'),
  specializations: yup
    .array()
    .of(yup.string())
    .min(1, 'Please select at least one specialization')
    .max(5, 'Please select no more than 5 specializations'),
  experience: yup
    .string()
    .required('Experience level is required'),
  certifications: yup
    .string()
    .required('Certifications are required')
    .min(10, 'Please provide more details about your certifications')
    .max(500, 'Certifications description cannot exceed 500 characters'),
  termsAccepted: yup
    .boolean()
    .oneOf([true], 'You must accept the terms and conditions')
})

const TrainerRegistrationForm = () => {
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordStrength, setPasswordStrength] = useState(0)
  const [isValidatingEmail, setIsValidatingEmail] = useState(false)
  const [isValidatingPhone, setIsValidatingPhone] = useState(false)
  const { registerTrainer, loading, error, clearError } = useAuth()
  const navigate = useNavigate()

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    watch,
    trigger,
    clearErrors
  } = useForm({
    resolver: yupResolver(schema),
    mode: 'onChange', // Enable real-time validation
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
      businessName: '',
      specializations: [],
      experience: '',
      certifications: '',
      termsAccepted: false
    }
  })

  const watchedPassword = watch('password')
  const watchedEmail = watch('email')
  const watchedPhone = watch('phone')
  const watchedSpecializations = watch('specializations')

  useEffect(() => {
    return () => clearError()
  }, [clearError])

  // Calculate password strength
  useEffect(() => {
    if (watchedPassword) {
      let strength = 0
      if (watchedPassword.length >= 8) strength += 1
      if (/[a-z]/.test(watchedPassword)) strength += 1
      if (/[A-Z]/.test(watchedPassword)) strength += 1
      if (/\d/.test(watchedPassword)) strength += 1
      if (/[@$!%*?&]/.test(watchedPassword)) strength += 1
      setPasswordStrength(strength)
    } else {
      setPasswordStrength(0)
    }
  }, [watchedPassword])

  // Real-time email validation
  useEffect(() => {
    const validateEmail = async () => {
      if (watchedEmail && watchedEmail.length > 5) {
        setIsValidatingEmail(true)
        try {
          await trigger('email')
        } catch (error) {
          // Validation handled by yup
        } finally {
          setIsValidatingEmail(false)
        }
      }
    }

    const timeoutId = setTimeout(validateEmail, 500)
    return () => clearTimeout(timeoutId)
  }, [watchedEmail, trigger])

  // Real-time phone validation
  useEffect(() => {
    const validatePhone = async () => {
      if (watchedPhone && watchedPhone.length > 5) {
        setIsValidatingPhone(true)
        try {
          await trigger('phone')
        } catch (error) {
          // Validation handled by yup
        } finally {
          setIsValidatingPhone(false)
        }
      }
    }

    const timeoutId = setTimeout(validatePhone, 500)
    return () => clearTimeout(timeoutId)
  }, [watchedPhone, trigger])

  // Format phone number as user types
  const formatPhoneNumber = (value) => {
    if (!value) return value
    
    // Remove all non-digit characters except +
    const phoneNumber = value.replace(/[^\d+]/g, '')
    
    // US phone number formatting
    if (phoneNumber.length <= 10 && !phoneNumber.startsWith('+')) {
      if (phoneNumber.length <= 3) {
        return phoneNumber
      }
      if (phoneNumber.length <= 6) {
        return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3)}`
      }
      return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3, 6)}-${phoneNumber.slice(6, 10)}`
    }
    
    return value
  }

  const getPasswordStrengthColor = () => {
    if (passwordStrength <= 2) return 'bg-red-500'
    if (passwordStrength <= 3) return 'bg-yellow-500'
    if (passwordStrength <= 4) return 'bg-blue-500'
    return 'bg-green-500'
  }

  const getPasswordStrengthText = () => {
    if (passwordStrength <= 2) return 'Weak'
    if (passwordStrength <= 3) return 'Fair'
    if (passwordStrength <= 4) return 'Good'
    return 'Strong'
  }

  const onSubmit = async (data) => {
    try {
      clearError()
      const trainerData = {
        ...data,
        role: 'trainer'
      }
      
      // The registerTrainer now returns { user, profile } and waits for complete auth state
      const result = await registerTrainer(trainerData)
      
      toast.success('Registration successful! Welcome to your dashboard.')
      
      // Navigate immediately since auth state is now fully loaded
      navigate('/dashboard')
    } catch (error) {
      if (error.message.includes('email-already-in-use')) {
        setError('email', { message: 'An account with this email already exists' })
      } else if (error.message.includes('weak-password')) {
        setError('password', { message: 'Password is too weak' })
      } else if (error.message.includes('profile loading timed out')) {
        toast.error('Registration completed but dashboard loading failed. Please refresh the page.')
      } else {
        toast.error(error.message || 'Registration failed. Please try again.')
      }
    }
  }

  const specializationOptions = [
    'Personal Training',
    'Strength Training',
    'Cardio Training',
    'Yoga',
    'Pilates',
    'CrossFit',
    'Bodybuilding',
    'Weight Loss',
    'Sports Performance',
    'Rehabilitation',
    'Nutrition Coaching',
    'Group Fitness'
  ]

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Create your trainer account
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium text-primary-600 hover:text-primary-500"
            >
              Sign in
            </Link>
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit(onSubmit)}>
          {/* Personal Information */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Personal Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700 mb-1">
                  First Name
                </label>
                <input
                  {...register('firstName')}
                  type="text"
                  className={`input ${errors.firstName ? 'input-error' : ''}`}
                  placeholder="John"
                  maxLength={50}
                />
                {errors.firstName && (
                  <p className="mt-1 text-sm text-red-600">{errors.firstName.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Letters, spaces, hyphens, and apostrophes only
                </p>
              </div>

              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700 mb-1">
                  Last Name
                </label>
                <input
                  {...register('lastName')}
                  type="text"
                  className={`input ${errors.lastName ? 'input-error' : ''}`}
                  placeholder="Doe"
                  maxLength={50}
                />
                {errors.lastName && (
                  <p className="mt-1 text-sm text-red-600">{errors.lastName.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Letters, spaces, hyphens, and apostrophes only
                </p>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    {...register('email')}
                    type="email"
                    className={`input ${errors.email ? 'input-error' : ''} ${
                      !errors.email && watchedEmail && watchedEmail.length > 5 ? 'ring-2 ring-green-500' : ''
                    }`}
                    placeholder="john@example.com"
                  />
                  {isValidatingEmail && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    </div>
                  )}
                  {!errors.email && watchedEmail && watchedEmail.length > 5 && !isValidatingEmail && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <svg className="h-4 w-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
                {errors.email && (
                  <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>
                )}
                {!errors.email && watchedEmail && watchedEmail.length > 5 && (
                  <p className="mt-1 text-sm text-green-600">✓ Email format is valid</p>
                )}
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-gray-700 mb-1">
                  Phone Number
                </label>
                <div className="relative">
                  <input
                    {...register('phone')}
                    type="tel"
                    className={`input ${errors.phone ? 'input-error' : ''} ${
                      !errors.phone && watchedPhone && watchedPhone.length > 5 ? 'ring-2 ring-green-500' : ''
                    }`}
                    placeholder="+1 (555) 123-4567"
                    onChange={(e) => {
                      const formatted = formatPhoneNumber(e.target.value)
                      e.target.value = formatted
                      register('phone').onChange(e)
                    }}
                  />
                  {isValidatingPhone && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    </div>
                  )}
                  {!errors.phone && watchedPhone && watchedPhone.length > 5 && !isValidatingPhone && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <svg className="h-4 w-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
                {errors.phone && (
                  <p className="mt-1 text-sm text-red-600">{errors.phone.message}</p>
                )}
                {!errors.phone && watchedPhone && watchedPhone.length > 5 && (
                  <p className="mt-1 text-sm text-green-600">✓ Phone number format is valid</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Supports US/International formats: +1 (555) 123-4567, +44 20 7123 4567, etc.
                </p>
              </div>
            </div>
          </div>

          {/* Password */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Account Security</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="relative">
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    {...register('password')}
                    type={showPassword ? 'text' : 'password'}
                    className={`input pr-10 ${errors.password ? 'input-error' : ''}`}
                    placeholder="••••••••"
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
                {errors.password && (
                  <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>
                )}
                
                {/* Password Strength Indicator */}
                {watchedPassword && (
                  <div className="mt-2">
                    <div className="flex items-center space-x-2">
                      <div className="flex-1 bg-gray-200 rounded-full h-2">
                        <div
                          className={`h-2 rounded-full transition-all duration-300 ${getPasswordStrengthColor()}`}
                          style={{ width: `${(passwordStrength / 5) * 100}%` }}
                        />
                      </div>
                      <span className={`text-sm font-medium ${
                        passwordStrength <= 2 ? 'text-red-500' :
                        passwordStrength <= 3 ? 'text-yellow-500' :
                        passwordStrength <= 4 ? 'text-blue-500' :
                        'text-green-500'
                      }`}>
                        {getPasswordStrengthText()}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">
                      <p>Password must contain:</p>
                      <ul className="list-disc list-inside space-y-1">
                        <li className={watchedPassword.length >= 8 ? 'text-green-600' : 'text-gray-400'}>
                          At least 8 characters
                        </li>
                        <li className={/[a-z]/.test(watchedPassword) ? 'text-green-600' : 'text-gray-400'}>
                          One lowercase letter
                        </li>
                        <li className={/[A-Z]/.test(watchedPassword) ? 'text-green-600' : 'text-gray-400'}>
                          One uppercase letter
                        </li>
                        <li className={/\d/.test(watchedPassword) ? 'text-green-600' : 'text-gray-400'}>
                          One number
                        </li>
                        <li className={/[@$!%*?&]/.test(watchedPassword) ? 'text-green-600' : 'text-gray-400'}>
                          One special character (@$!%*?&)
                        </li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>

              <div className="relative">
                <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    {...register('confirmPassword')}
                    type={showConfirmPassword ? 'text' : 'password'}
                    className={`input pr-10 ${errors.confirmPassword ? 'input-error' : ''}`}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? (
                      <EyeSlashIcon className="h-5 w-5 text-gray-400" />
                    ) : (
                      <EyeIcon className="h-5 w-5 text-gray-400" />
                    )}
                  </button>
                </div>
                {errors.confirmPassword && (
                  <p className="mt-1 text-sm text-red-600">{errors.confirmPassword.message}</p>
                )}
              </div>
            </div>
          </div>

          {/* Professional Information */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Professional Information</h3>
            <div className="space-y-4">
              <div>
                <label htmlFor="businessName" className="block text-sm font-medium text-gray-700 mb-1">
                  Business Name
                </label>
                <input
                  {...register('businessName')}
                  type="text"
                  className={`input ${errors.businessName ? 'input-error' : ''}`}
                  placeholder="Fitness Pro Training"
                  maxLength={100}
                />
                {errors.businessName && (
                  <p className="mt-1 text-sm text-red-600">{errors.businessName.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Specializations (Select 1-5 specializations)
                </label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {specializationOptions.map((spec) => (
                    <label key={spec} className="flex items-center">
                      <input
                        {...register('specializations')}
                        type="checkbox"
                        value={spec}
                        className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                      />
                      <span className="ml-2 text-sm text-gray-700">{spec}</span>
                    </label>
                  ))}
                </div>
                {errors.specializations && (
                  <p className="mt-1 text-sm text-red-600">{errors.specializations.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Select between 1-5 specializations that best describe your expertise
                </p>
              </div>

              <div>
                <label htmlFor="experience" className="block text-sm font-medium text-gray-700 mb-1">
                  Experience Level
                </label>
                <select
                  {...register('experience')}
                  className={`input ${errors.experience ? 'input-error' : ''}`}
                >
                  <option value="">Select experience level</option>
                  <option value="beginner">Beginner (0-2 years)</option>
                  <option value="intermediate">Intermediate (2-5 years)</option>
                  <option value="advanced">Advanced (5-10 years)</option>
                  <option value="expert">Expert (10+ years)</option>
                </select>
                {errors.experience && (
                  <p className="mt-1 text-sm text-red-600">{errors.experience.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="certifications" className="block text-sm font-medium text-gray-700 mb-1">
                  Certifications
                </label>
                <textarea
                  {...register('certifications')}
                  rows={3}
                  className={`input ${errors.certifications ? 'input-error' : ''}`}
                  placeholder="List your certifications, e.g., NASM-CPT, ACSM-CPT, etc."
                  maxLength={500}
                />
                {errors.certifications && (
                  <p className="mt-1 text-sm text-red-600">{errors.certifications.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Maximum 500 characters. Include certification names, issuing organizations, and expiration dates if applicable.
                </p>
              </div>
            </div>
          </div>

          {/* Terms and Conditions */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <div className="flex items-center">
              <input
                {...register('termsAccepted')}
                type="checkbox"
                className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
              />
              <label htmlFor="termsAccepted" className="ml-2 block text-sm text-gray-900">
                I agree to the{' '}
                <Link to="/terms" className="text-primary-600 hover:text-primary-500">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link to="/privacy" className="text-primary-600 hover:text-primary-500">
                  Privacy Policy
                </Link>
              </label>
            </div>
            {errors.termsAccepted && (
              <p className="mt-1 text-sm text-red-600">{errors.termsAccepted.message}</p>
            )}
          </div>

          {error && (
            <div className="rounded-md bg-red-50 p-4">
              <div className="text-sm text-red-800">{error}</div>
            </div>
          )}

          <div>
            <button
              type="submit"
              disabled={isSubmitting || loading}
              className="group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting || loading ? (
                <div className="flex items-center">
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                  Creating account...
                </div>
              ) : (
                'Create trainer account'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default TrainerRegistrationForm 