import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AuthProvider } from './contexts/AuthContext'
import { NotificationProvider } from './components/ui/NotificationSystem'
import ErrorBoundary from './components/ui/ErrorBoundary'
import ProtectedRoute from './components/auth/ProtectedRoute'
import RoleProtectedRoute from './components/auth/RoleProtectedRoute'
import LoginForm from './components/auth/LoginForm'
import Register from './pages/Register'
import PasswordResetForm from './components/auth/PasswordResetForm'
import Dashboard from './pages/Dashboard'
import ClientDashboard from './pages/client/ClientDashboard'

// Trainer Layout and Pages
import TrainerLayout from './components/layout/TrainerLayout'
import TrainerDashboardContent from './components/dashboard/TrainerDashboardContent'
import TrainerClients from './pages/trainer/TrainerClients'
import TrainerCalendar from './pages/trainer/TrainerCalendar'
import TrainerSessions from './pages/trainer/TrainerSessions'
import TrainerCommunications from './pages/trainer/TrainerCommunications'
import TrainerInvoicing from './pages/trainer/TrainerInvoicing'
import TrainerReports from './pages/trainer/TrainerReports'
import TrainerEmailTemplates from './pages/trainer/TrainerEmailTemplates'
import TrainerSettings from './pages/trainer/TrainerSettings'

// Client Layout and Pages
import ClientLayout from './components/layout/ClientLayout'
import ClientAppointments from './pages/client/ClientAppointments'
import ClientMessages from './pages/client/ClientMessages'
import ClientInvoices from './pages/client/ClientInvoices'
import ClientProfile from './pages/client/ClientProfile'
import ClientSettings from './pages/client/ClientSettings'

// Demo components (keeping for now)
import ResponsiveDemo from './components/ResponsiveDemo'
import AccessibilityDemo from './components/AccessibilityDemo'

// Test component to verify app is loading
const TestPage = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50">
    <div className="text-center">
      <h1 className="text-2xl font-bold text-gray-900 mb-4">App is working!</h1>
      <p className="text-gray-600">If you see this page, the routing is working correctly.</p>
      <div className="mt-4 space-x-4">
        <a href="/login" className="text-blue-600 hover:text-blue-800">Login</a>
        <a href="/register" className="text-blue-600 hover:text-blue-800">Register</a>
        <a href="/dashboard" className="text-blue-600 hover:text-blue-800">Dashboard</a>
      </div>
    </div>
  </div>
)

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NotificationProvider>
          <Router>
            <div className="App">
              <Routes>
                {/* Simple fallback route for debugging */}
                <Route path="/debug" element={
                  <div className="min-h-screen flex items-center justify-center bg-gray-50">
                    <div className="text-center">
                      <h1 className="text-2xl font-bold text-gray-900 mb-4">App Debug Mode</h1>
                      <p className="text-gray-600 mb-4">If you can see this, the basic app structure is working.</p>
                      <div className="space-y-2">
                        <p className="text-sm text-gray-500">Check the browser console for any errors.</p>
                        <p className="text-sm text-gray-500">Firebase config status should be logged above.</p>
                      </div>
                    </div>
                  </div>
                } />
                
                {/* Test route */}
                <Route path="/test" element={<TestPage />} />
                
                {/* Public routes */}
                <Route path="/login" element={<LoginForm />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<PasswordResetForm />} />
                
                {/* Trainer routes with layout */}
                <Route path="/trainer" element={
                  <RoleProtectedRoute allowedRoles={['trainer']}>
                    <TrainerLayout />
                  </RoleProtectedRoute>
                }>
                  <Route path="dashboard" element={<TrainerDashboardContent />} />
                  <Route path="clients" element={<TrainerClients />} />
                  <Route path="calendar" element={<TrainerCalendar />} />
                  <Route path="sessions" element={<TrainerSessions />} />
                  <Route path="communications" element={<TrainerCommunications />} />
                  <Route path="invoicing" element={<TrainerInvoicing />} />
                  <Route path="reports" element={<TrainerReports />} />
                  <Route path="email-templates" element={<TrainerEmailTemplates />} />
                  <Route path="settings" element={<TrainerSettings />} />
                  {/* Redirect /trainer to /trainer/dashboard */}
                  <Route index element={<Navigate to="/trainer/dashboard" replace />} />
                </Route>
                
                {/* Client routes with layout */}
                <Route path="/client" element={
                  <RoleProtectedRoute allowedRoles={['client']}>
                    <ClientLayout />
                  </RoleProtectedRoute>
                }>
                  <Route path="dashboard" element={<ClientDashboard />} />
                  <Route path="appointments" element={<ClientAppointments />} />
                  <Route path="messages" element={<ClientMessages />} />
                  <Route path="invoices" element={<ClientInvoices />} />
                  <Route path="profile" element={<ClientProfile />} />
                  <Route path="settings" element={<ClientSettings />} />
                  {/* Redirect /client to /client/dashboard */}
                  <Route index element={<Navigate to="/client/dashboard" replace />} />
                </Route>
                
                {/* Generic protected dashboard route - redirects based on role */}
                <Route path="/dashboard" element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                } />
                
                {/* Demo routes (keeping for development) */}
                <Route path="/demo/responsive" element={<ResponsiveDemo />} />
                <Route path="/demo/accessibility" element={<AccessibilityDemo />} />
                
                {/* Redirect root to debug page for now */}
                <Route path="/" element={<Navigate to="/debug" replace />} />
                
                {/* Catch-all route */}
                <Route path="*" element={<Navigate to="/debug" replace />} />
              </Routes>
              
              {/* Toast notifications (keeping for backward compatibility) */}
              <Toaster
                position="top-right"
                toastOptions={{
                  duration: 4000,
                  style: {
                    background: '#363636',
                    color: '#fff',
                  },
                  success: {
                    style: {
                      background: '#10b981',
                    },
                  },
                  error: {
                    style: {
                      background: '#ef4444',
                    },
                  },
                }}
              />
            </div>
          </Router>
        </NotificationProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App 