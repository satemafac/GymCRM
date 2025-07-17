import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

const RoleProtectedRoute = ({ children, allowedRoles, fallbackPath = '/login' }) => {
  const { user, userProfile, loading, isAuthenticated } = useAuth()
  const location = useLocation()

  // Show loading spinner while checking authentication or waiting for user profile
  if (loading || (user && !userProfile)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    )
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated()) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Check if user has required role (use userProfile.role instead of user.role)
  const userRole = userProfile?.role || user?.role;
  if (allowedRoles && !allowedRoles.includes(userRole)) {
    // Redirect to appropriate dashboard based on current role
    const redirectPath = userRole === 'trainer' 
      ? '/trainer/dashboard' 
      : userRole === 'client' 
        ? '/client/dashboard'
        : fallbackPath
    
    return <Navigate to={redirectPath} replace />
  }

  return children
}

export default RoleProtectedRoute 