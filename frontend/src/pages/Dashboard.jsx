import React, { useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'

const Dashboard = () => {
  const { user, loading, isAuthenticated } = useAuth()
  const navigate = useNavigate()

  // Redirect users to their role-specific dashboards
  useEffect(() => {
    if (!loading && isAuthenticated() && user?.role) {
      switch (user.role) {
        case 'trainer':
          navigate('/trainer/dashboard', { replace: true })
          break
        case 'client':
          navigate('/client/dashboard', { replace: true })
          break
        default:
          console.warn('Unknown user role:', user.role)
          break
      }
    }
  }, [user, loading, isAuthenticated, navigate])

  // Show loading while redirecting
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  // Fallback content (should rarely be seen due to redirect)
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto py-12 px-4 sm:px-6 lg:px-8">
        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="px-4 py-5 sm:p-6">
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Redirecting...</h1>
            <p className="text-gray-600">Please wait while we redirect you to your dashboard.</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Dashboard 