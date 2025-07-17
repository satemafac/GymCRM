import React, { createContext, useContext, useState, useEffect } from 'react'
import AuthService from '../services/auth'

const AuthContext = createContext()

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Initialize auth state
  useEffect(() => {
    let unsubscribe = null

    // Initialize AuthService and set up listener
    const initializeAuth = async () => {
      try {
        // Initialize the auth service
        await AuthService.init()
        
        // Set up auth state listener
        unsubscribe = AuthService.onAuthStateChange(async (user) => {
          setUser(user)
          
          // Fetch user profile if user is authenticated
          if (user) {
            try {
              const profile = await AuthService.getUserProfile(user.uid)
              if (profile) {
                setUserProfile(profile)
              } else {
                setUserProfile(null)
              }
            } catch (error) {
              console.error('Error fetching user profile:', error)
              setUserProfile(null)
            }
            // Set loading to false after profile fetch attempt (success or failure)
            setLoading(false)
          } else {
            setUserProfile(null)
            // Set loading to false when user is null (logged out)
            setLoading(false)
          }
        })

        // Check initial auth state
        const currentUser = AuthService.getCurrentUser()
        if (currentUser) {
          // If user is already logged in, we'll wait for the onAuthStateChange to handle profile loading
          // Don't set loading to false here
        } else {
          // If no user is logged in, we can set loading to false immediately
          setLoading(false)
        }
      } catch (error) {
        console.error('Error initializing auth:', error)
        setError(error.message)
        setLoading(false)
      }
    }

    initializeAuth()

    // Return cleanup function
    return () => {
      if (unsubscribe) {
        unsubscribe()
      }
    }
  }, [])

  // Auth methods
  const login = async (email, password, rememberMe = false) => {
    try {
      setError(null)
      setLoading(true)
      const userData = await AuthService.login(email, password, rememberMe)
      setUser(userData)
      
      // Don't set loading to false here - let the onAuthStateChange handle it
      // after userProfile is loaded
      return userData
    } catch (error) {
      setError(error.message)
      setLoading(false) // Only set loading to false on error
      throw error
    }
  }

  const registerTrainer = async (trainerData) => {
    try {
      setError(null)
      setLoading(true)
      const { email, password, rememberMe, firstName, lastName, ...userData } = trainerData
      
      // Combine firstName and lastName into name field
      const userDataWithName = {
        ...userData,
        name: `${firstName} ${lastName}`.trim()
      }
      
      const result = await AuthService.registerTrainer(email, password, userDataWithName, rememberMe)
      setUser(result)
      
      // Don't set loading to false here - let the onAuthStateChange handle it
      // after userProfile is loaded
      return result
    } catch (error) {
      setError(error.message)
      setLoading(false) // Only set loading to false on error
      throw error
    }
  }

  const createClientAccount = async (clientData) => {
    try {
      setError(null)
      setLoading(true)
      const { email, password, trainerId, rememberMe, firstName, lastName, fitnessGoals, healthConditions, ...userData } = clientData
      
      // Combine firstName and lastName into name field
      const userDataWithName = {
        ...userData,
        name: `${firstName} ${lastName}`.trim(),
        // Map form fields to expected database fields
        goals: fitnessGoals || [],
        medicalConditions: healthConditions ? [healthConditions] : []
      }
      
      const result = await AuthService.createClientAccount(email, password, userDataWithName, trainerId, rememberMe)
      setUser(result)
      
      // Don't set loading to false here - let the onAuthStateChange handle it
      // after userProfile is loaded
      return result
    } catch (error) {
      setError(error.message)
      setLoading(false) // Only set loading to false on error
      throw error
    }
  }

  const logout = async () => {
    try {
      setError(null)
      await AuthService.logout()
      setUser(null)
    } catch (error) {
      setError(error.message)
      throw error
    }
  }

  const sendPasswordResetEmail = async (email) => {
    try {
      setError(null)
      await AuthService.resetPassword(email)
    } catch (error) {
      setError(error.message)
      throw error
    }
  }

  const updateProfile = async (updates) => {
    try {
      setError(null)
      if (user?.uid) {
        await AuthService.updateUserProfile(user.uid, updates)
        // Refresh the user profile after update
        const updatedProfile = await AuthService.getUserProfile(user.uid)
        setUserProfile(updatedProfile)
        return updatedProfile
      }
    } catch (error) {
      setError(error.message)
      throw error
    }
  }

  const changePassword = async (currentPassword, newPassword) => {
    try {
      setError(null)
      await AuthService.changePassword(currentPassword, newPassword)
    } catch (error) {
      setError(error.message)
      throw error
    }
  }

  // Helper methods
  const isAuthenticated = () => !!user
  const hasRole = (role) => user?.role === role
  const isTrainer = () => hasRole('trainer')
  const isClient = () => hasRole('client')
  const isAdmin = () => hasRole('admin')

  const value = {
    user,
    userProfile,
    loading,
    error,
    login,
    registerTrainer,
    createClientAccount,
    logout,
    sendPasswordResetEmail,
    updateProfile,
    changePassword,
    isAuthenticated,
    hasRole,
    isTrainer,
    isClient,
    isAdmin,
    clearError: () => setError(null)
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export default AuthContext 