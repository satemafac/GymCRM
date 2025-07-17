import React, { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import TrainerRegistrationForm from '../components/auth/TrainerRegistrationForm'
import ClientRegistrationForm from '../components/auth/ClientRegistrationForm'

const Register = () => {
  const [searchParams] = useSearchParams()
  const [registrationType, setRegistrationType] = useState(() => {
    // Check if there's a trainer invitation in the URL
    const trainerId = searchParams.get('trainerId')
    const invitationCode = searchParams.get('code')
    
    if (trainerId && invitationCode) {
      return 'client'
    }
    
    // Default to trainer registration
    return 'trainer'
  })

  const isInvitedClient = searchParams.get('trainerId') && searchParams.get('code')

  return (
    <div className="min-h-screen bg-gray-50">
      {!isInvitedClient && (
        <div className="bg-white border-b">
          <div className="max-w-md mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-center py-4">
              <div className="inline-flex rounded-lg bg-gray-100 p-1">
                <button
                  onClick={() => setRegistrationType('trainer')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    registrationType === 'trainer'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Trainer Registration
                </button>
                <button
                  onClick={() => setRegistrationType('client')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    registrationType === 'client'
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Client Registration
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {registrationType === 'trainer' ? (
        <TrainerRegistrationForm />
      ) : (
        <ClientRegistrationForm />
      )}
    </div>
  )
}

export default Register 