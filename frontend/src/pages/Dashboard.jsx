import React, { useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'

const Dashboard = () => {
  const { user, userProfile, loading, isAuthenticated } = useAuth()
  const navigate = useNavigate()

  // Redirect users to their role-specific dashboards
  useEffect(() => {
    if (!loading && isAuthenticated() && userProfile?.role) {
      switch (userProfile.role) {
        case 'trainer':
          navigate('/trainer/dashboard', { replace: true })
          break
        case 'client':
          navigate('/client/dashboard', { replace: true })
          break
        default:
          console.warn('Unknown user role:', userProfile.role)
          break
      }
    }
  }, [user, userProfile, loading, isAuthenticated, navigate])

  // Show loading while auth state is being determined
  if (loading || !userProfile) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading your dashboard...</p>
        </div>
      </div>
    )
  }

  // If we reach here, something went wrong with the redirect
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="text-red-600 mb-4">
          <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Dashboard Access Issue</h2>
        <p className="text-gray-600 mb-4">Unable to determine your dashboard. Please try refreshing the page.</p>
        <button 
          onClick={() => window.location.reload()}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
        >
          Refresh Page
        </button>
      </div>
    </div>
  )
}

export default Dashboard 