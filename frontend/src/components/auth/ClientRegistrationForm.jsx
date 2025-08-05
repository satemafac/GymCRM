import React, { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import * as yup from 'yup'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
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
  dateOfBirth: yup
    .date()
    .required('Date of birth is required')
    .max(new Date(), 'Date of birth cannot be in the future')
    .test('age-validation', 'You must be at least 13 years old', function(value) {
      if (!value) return false
      const today = new Date()
      const birthDate = new Date(value)
      const age = today.getFullYear() - birthDate.getFullYear()
      const monthDiff = today.getMonth() - birthDate.getMonth()
      
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
        return age - 1 >= 13
      }
      return age >= 13
    }),
  gender: yup
    .string()
    .required('Gender is required')
    .oneOf(['male', 'female', 'non-binary', 'prefer-not-to-say'], 'Please select a valid gender option'),
  height: yup.object().shape({
    feet: yup
      .number()
      .required('Height is required')
      .min(3, 'Height must be at least 3 feet')
      .max(8, 'Height cannot exceed 8 feet')
      .integer('Feet must be a whole number'),
    inches: yup
      .number()
      .required('Inches are required')
      .min(0, 'Inches cannot be negative')
      .max(11, 'Inches cannot exceed 11')
      .integer('Inches must be a whole number')
  }),
  weight: yup
    .number()
    .required('Weight is required')
    .min(50, 'Weight must be at least 50 lbs')
    .max(1000, 'Weight cannot exceed 1000 lbs')
    .positive('Weight must be a positive number'),
  fitnessGoals: yup
    .array()
    .of(yup.string())
    .min(1, 'Please select at least one fitness goal')
    .max(5, 'Please select no more than 5 fitness goals'),
  healthConditions: yup
    .string()
    .optional()
    .max(1000, 'Health conditions description cannot exceed 1000 characters'),
  emergencyContact: yup.object().shape({
    name: yup
      .string()
      .required('Emergency contact name is required')
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name cannot exceed 100 characters')
      .matches(/^[a-zA-Z\s'-]+$/, 'Name can only contain letters, spaces, hyphens, and apostrophes'),
    phone: yup
      .string()
      .required('Emergency contact phone is required')
      .test('phone-validation', 'Please enter a valid phone number', function(value) {
        if (!value) return false
        
        // Same phone validation as main phone field
        const cleaned = value.replace(/[^\d+]/g, '')
        const formats = [
          /^\+1[2-9]\d{9}$/, /^\+44[1-9]\d{8,9}$/, /^\+33[1-9]\d{8}$/, /^\+49[1-9]\d{10,11}$/,
          /^\+86[1-9]\d{10}$/, /^\+81[1-9]\d{9,10}$/, /^\+91[6-9]\d{9}$/, /^\+61[2-9]\d{8}$/,
          /^\+55[1-9]\d{10}$/, /^\+7[3-9]\d{9}$/, /^[2-9]\d{9}$/, /^\(\d{3}\)\s?\d{3}-\d{4}$/,
          /^\d{3}[-.]?\d{3}[-.]?\d{4}$/
        ]
        return formats.some(format => format.test(cleaned)) || formats.some(format => format.test(value))
      }),
    relationship: yup
      .string()
      .required('Emergency contact relationship is required')
  }),
  termsAccepted: yup
    .boolean()
    .oneOf([true], 'You must accept the terms and conditions')
})

const ClientRegistrationForm = ({ invitationToken: propInvitationToken }) => {
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordStrength, setPasswordStrength] = useState(0)
  const [isValidatingEmail, setIsValidatingEmail] = useState(false)
  const [isValidatingPhone, setIsValidatingPhone] = useState(false)
  const [isValidatingEmergencyPhone, setIsValidatingEmergencyPhone] = useState(false)
  const { createClientAccount, loading, error, clearError } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const invitationToken = propInvitationToken || searchParams.get('token')

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    setValue,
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
      dateOfBirth: '',
      gender: '',
      height: {
        feet: '',
        inches: ''
      },
      weight: '',
      fitnessGoals: [],
      healthConditions: '',
      emergencyContact: {
        name: '',
        phone: '',
        relationship: ''
      },
      termsAccepted: false
    }
  })

  const watchedPassword = watch('password')
  const watchedEmail = watch('email')
  const watchedPhone = watch('phone')
  const watchedEmergencyPhone = watch('emergencyContact.phone')

  useEffect(() => {
    // Pre-populate email if it's in the URL params (from invitation)
    const invitedEmail = searchParams.get('email')
    if (invitedEmail) {
      setValue('email', invitedEmail)
    }
  }, [searchParams, setValue])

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

  // Real-time emergency phone validation
  useEffect(() => {
    const validateEmergencyPhone = async () => {
      if (watchedEmergencyPhone && watchedEmergencyPhone.length > 5) {
        setIsValidatingEmergencyPhone(true)
        try {
          await trigger('emergencyContact.phone')
        } catch (error) {
          // Validation handled by yup
        } finally {
          setIsValidatingEmergencyPhone(false)
        }
      }
    }

    const timeoutId = setTimeout(validateEmergencyPhone, 500)
    return () => clearTimeout(timeoutId)
  }, [watchedEmergencyPhone, trigger])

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
      const clientData = {
        ...data,
        role: 'client',
        invitationToken: invitationToken || null
      }
      
      // The createClientAccount now returns { user, profile } and waits for complete auth state
      const result = await createClientAccount(clientData)
      
      toast.success('Registration successful! Welcome to your dashboard.')
      
      // Navigate immediately since auth state is now fully loaded
      navigate('/dashboard')
    } catch (error) {
      if (error.message.includes('email-already-in-use')) {
        setError('email', { message: 'An account with this email already exists' })
      } else if (error.message.includes('weak-password')) {
        setError('password', { message: 'Password is too weak' })
      } else if (error.message.includes('invalid-invitation')) {
        toast.error('Invalid invitation token. Please check your invitation link.')
      } else if (error.message.includes('profile loading timed out')) {
        toast.error('Registration completed but dashboard loading failed. Please refresh the page.')
      } else {
        toast.error(error.message || 'Registration failed. Please try again.')
      }
    }
  }

  const fitnessGoalOptions = [
    'Weight Loss',
    'Muscle Building',
    'Strength Training',
    'Cardiovascular Health',
    'Flexibility & Mobility',
    'Sports Performance',
    'Rehabilitation',
    'General Fitness',
    'Endurance Training',
    'Body Composition'
  ]

  const relationshipOptions = [
    'Spouse',
    'Parent',
    'Child',
    'Sibling',
    'Friend',
    'Other'
  ]

  const genderOptions = [
    { value: 'male', label: 'Male' },
    { value: 'female', label: 'Female' },
    { value: 'non-binary', label: 'Non-binary' },
    { value: 'prefer-not-to-say', label: 'Prefer not to say' }
  ]

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Create your client account
          </h2>
          {invitationToken && (
            <p className="mt-2 text-center text-sm text-gray-600">
              You've been invited to join as a client
            </p>
          )}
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
                    disabled={!!searchParams.get('email')}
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

              <div>
                <label htmlFor="dateOfBirth" className="block text-sm font-medium text-gray-700 mb-1">
                  Date of Birth
                </label>
                <input
                  {...register('dateOfBirth')}
                  type="date"
                  className={`input ${errors.dateOfBirth ? 'input-error' : ''}`}
                />
                {errors.dateOfBirth && (
                  <p className="mt-1 text-sm text-red-600">{errors.dateOfBirth.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="gender" className="block text-sm font-medium text-gray-700 mb-1">
                  Gender
                </label>
                <select
                  {...register('gender')}
                  className={`input ${errors.gender ? 'input-error' : ''}`}
                >
                  <option value="">Select gender</option>
                  {genderOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {errors.gender && (
                  <p className="mt-1 text-sm text-red-600">{errors.gender.message}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Height
                </label>
                <div className="flex space-x-2">
                  <div className="flex-1">
                    <input
                      {...register('height.feet', { valueAsNumber: true })}
                      type="number"
                      min="3"
                      max="8"
                      className={`input ${errors.height?.feet ? 'input-error' : ''}`}
                      placeholder="5"
                    />
                    <p className="mt-1 text-xs text-gray-500 text-center">Feet</p>
                  </div>
                  <div className="flex-1">
                    <input
                      {...register('height.inches', { valueAsNumber: true })}
                      type="number"
                      min="0"
                      max="11"
                      className={`input ${errors.height?.inches ? 'input-error' : ''}`}
                      placeholder="10"
                    />
                    <p className="mt-1 text-xs text-gray-500 text-center">Inches</p>
                  </div>
                </div>
                {(errors.height?.feet || errors.height?.inches) && (
                  <p className="mt-1 text-sm text-red-600">
                    {errors.height?.feet?.message || errors.height?.inches?.message}
                  </p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Enter your height in feet and inches (e.g., 5 feet 10 inches)
                </p>
              </div>

              <div>
                <label htmlFor="weight" className="block text-sm font-medium text-gray-700 mb-1">
                  Weight (lbs)
                </label>
                <input
                  {...register('weight', { valueAsNumber: true })}
                  type="number"
                  min="50"
                  max="1000"
                  step="0.1"
                  className={`input ${errors.weight ? 'input-error' : ''}`}
                  placeholder="150"
                />
                {errors.weight && (
                  <p className="mt-1 text-sm text-red-600">{errors.weight.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Enter your weight in pounds (50-1000 lbs)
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

          {/* Fitness Information */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Fitness Information</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Fitness Goals (Select 1-5 goals)
                </label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {fitnessGoalOptions.map((goal) => (
                    <label key={goal} className="flex items-center">
                      <input
                        {...register('fitnessGoals')}
                        type="checkbox"
                        value={goal}
                        className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                      />
                      <span className="ml-2 text-sm text-gray-700">{goal}</span>
                    </label>
                  ))}
                </div>
                {errors.fitnessGoals && (
                  <p className="mt-1 text-sm text-red-600">{errors.fitnessGoals.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Select between 1-5 fitness goals that best describe your objectives
                </p>
              </div>

              <div>
                <label htmlFor="healthConditions" className="block text-sm font-medium text-gray-700 mb-1">
                  Health Conditions or Limitations (Optional)
                </label>
                <textarea
                  {...register('healthConditions')}
                  rows={3}
                  className="input"
                  placeholder="Please describe any health conditions, injuries, or physical limitations we should be aware of..."
                  maxLength={1000}
                />
                {errors.healthConditions && (
                  <p className="mt-1 text-sm text-red-600">{errors.healthConditions.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Maximum 1000 characters. Include any relevant medical conditions, injuries, or physical limitations.
                </p>
              </div>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="bg-white p-6 rounded-lg shadow-sm">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Emergency Contact</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="emergencyContact.name" className="block text-sm font-medium text-gray-700 mb-1">
                  Full Name
                </label>
                <input
                  {...register('emergencyContact.name')}
                  type="text"
                  className={`input ${errors.emergencyContact?.name ? 'input-error' : ''}`}
                  placeholder="Jane Doe"
                  maxLength={100}
                />
                {errors.emergencyContact?.name && (
                  <p className="mt-1 text-sm text-red-600">{errors.emergencyContact.name.message}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Letters, spaces, hyphens, and apostrophes only
                </p>
              </div>

              <div>
                <label htmlFor="emergencyContact.phone" className="block text-sm font-medium text-gray-700 mb-1">
                  Phone Number
                </label>
                <div className="relative">
                  <input
                    {...register('emergencyContact.phone')}
                    type="tel"
                    className={`input ${errors.emergencyContact?.phone ? 'input-error' : ''} ${
                      !errors.emergencyContact?.phone && watchedEmergencyPhone && watchedEmergencyPhone.length > 5 ? 'ring-2 ring-green-500' : ''
                    }`}
                    placeholder="+1 (555) 123-4567"
                    onChange={(e) => {
                      const formatted = formatPhoneNumber(e.target.value)
                      e.target.value = formatted
                      register('emergencyContact.phone').onChange(e)
                    }}
                  />
                  {isValidatingEmergencyPhone && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    </div>
                  )}
                  {!errors.emergencyContact?.phone && watchedEmergencyPhone && watchedEmergencyPhone.length > 5 && !isValidatingEmergencyPhone && (
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
                      <svg className="h-4 w-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
                {errors.emergencyContact?.phone && (
                  <p className="mt-1 text-sm text-red-600">{errors.emergencyContact.phone.message}</p>
                )}
                {!errors.emergencyContact?.phone && watchedEmergencyPhone && watchedEmergencyPhone.length > 5 && (
                  <p className="mt-1 text-sm text-green-600">✓ Phone number format is valid</p>
                )}
              </div>

              <div className="md:col-span-2">
                <label htmlFor="emergencyContact.relationship" className="block text-sm font-medium text-gray-700 mb-1">
                  Relationship
                </label>
                <select
                  {...register('emergencyContact.relationship')}
                  className={`input ${errors.emergencyContact?.relationship ? 'input-error' : ''}`}
                >
                  <option value="">Select relationship</option>
                  {relationshipOptions.map((relationship) => (
                    <option key={relationship} value={relationship}>
                      {relationship}
                    </option>
                  ))}
                </select>
                {errors.emergencyContact?.relationship && (
                  <p className="mt-1 text-sm text-red-600">{errors.emergencyContact.relationship.message}</p>
                )}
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
                </Link>
                ,{' '}
                <Link to="/privacy" className="text-primary-600 hover:text-primary-500">
                  Privacy Policy
                </Link>
                , and{' '}
                <Link to="/waiver" className="text-primary-600 hover:text-primary-500">
                  Fitness Waiver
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
                'Create client account'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ClientRegistrationForm 