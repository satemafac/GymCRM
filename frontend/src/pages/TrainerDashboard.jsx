import React, { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useNavigate } from 'react-router-dom'
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore'
import { db } from '../config/firebase'
import toast from 'react-hot-toast'

const TrainerDashboard = () => {
  const { user, userProfile, loading, logout } = useAuth()
  const navigate = useNavigate()
  const [dataLoading, setDataLoading] = useState(true)
  const [stats, setStats] = useState({
    totalClients: 0,
    activeClients: 0,
    todaySessions: 0,
    thisWeekSessions: 0,
    monthlyRevenue: 0
  })
  const [upcomingSessions, setUpcomingSessions] = useState([])
  const [recentActivity, setRecentActivity] = useState([])


  // Fetch dashboard data
  useEffect(() => {
    const fetchDashboardData = async () => {
      if (!user?.uid) return

      try {
        setDataLoading(true)

        // Fetch clients stats
        const clientsQuery = query(
          collection(db, 'users'),
          where('role', '==', 'client'),
          where('trainerId', '==', user.uid)
        )
        const clientsSnapshot = await getDocs(clientsQuery)
        const clients = clientsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
        
        const totalClients = clients.length
        const activeClients = clients.filter(client => client.isActive === true).length

        // Fetch sessions stats
        const sessionsQuery = query(
          collection(db, 'sessions'),
          where('trainerId', '==', user.uid)
        )
        const sessionsSnapshot = await getDocs(sessionsQuery)
        const sessions = sessionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))

        // Calculate today's sessions
        const today = new Date()
        const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000)
        
        const todaySessions = sessions.filter(session => {
          const sessionDate = new Date(session.scheduledDate?.seconds * 1000 || session.scheduledDate)
          return sessionDate >= todayStart && sessionDate < todayEnd
        }).length

        // Calculate this week's sessions
        const weekStart = new Date(today.getTime() - (today.getDay() * 24 * 60 * 60 * 1000))
        const weekEnd = new Date(weekStart.getTime() + (7 * 24 * 60 * 60 * 1000))
        
        const thisWeekSessions = sessions.filter(session => {
          const sessionDate = new Date(session.scheduledDate?.seconds * 1000 || session.scheduledDate)
          return sessionDate >= weekStart && sessionDate < weekEnd
        }).length

        // Calculate monthly revenue (mock calculation - would need invoice data)
        const monthlyRevenue = sessions.filter(session => {
          const sessionDate = new Date(session.scheduledDate?.seconds * 1000 || session.scheduledDate)
          const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
          const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0)
          return sessionDate >= monthStart && sessionDate <= monthEnd && session.status === 'completed'
        }).reduce((total, session) => total + (session.pricing?.totalCost || 0), 0)

        // Get upcoming sessions for today
        const upcomingToday = sessions
          .filter(session => {
            const sessionDate = new Date(session.scheduledDate?.seconds * 1000 || session.scheduledDate)
            return sessionDate >= todayStart && sessionDate < todayEnd && session.status === 'scheduled'
          })
          .sort((a, b) => {
            const aTime = new Date(a.scheduledTime?.seconds * 1000 || a.scheduledTime)
            const bTime = new Date(b.scheduledTime?.seconds * 1000 || b.scheduledTime)
            return aTime - bTime
          })
          .slice(0, 5)

        // Create recent activity from sessions and clients
        const recentActivities = []
        
        // Add recent client registrations
        const recentClients = clients
          .filter(client => client.createdAt)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .slice(0, 3)
        
        recentClients.forEach(client => {
          recentActivities.push({
            id: `client-${client.id}`,
            type: 'client_registration',
            title: 'New client registration',
            description: `${client.name} joined your training program`,
            time: client.createdAt,
            icon: '👤',
            color: 'bg-blue-100 text-blue-600'
          })
        })

        // Add recent completed sessions
        const recentSessions = sessions
          .filter(session => session.status === 'completed')
          .sort((a, b) => new Date(b.scheduledDate?.seconds * 1000 || b.scheduledDate) - new Date(a.scheduledDate?.seconds * 1000 || a.scheduledDate))
          .slice(0, 3)

        recentSessions.forEach(session => {
          const client = clients.find(c => c.id === session.clientId)
          recentActivities.push({
            id: `session-${session.id}`,
            type: 'session_completed',
            title: 'Session completed',
            description: `Training session with ${client?.name || 'client'}`,
            time: session.scheduledDate?.seconds ? new Date(session.scheduledDate.seconds * 1000).toISOString() : session.scheduledDate,
            icon: '✅',
            color: 'bg-green-100 text-green-600'
          })
        })

        // Sort activities by time and take top 5
        const sortedActivities = recentActivities
          .sort((a, b) => new Date(b.time) - new Date(a.time))
          .slice(0, 5)

        // Update state
        setStats({
          totalClients,
          activeClients,
          todaySessions,
          thisWeekSessions,
          monthlyRevenue
        })
        setUpcomingSessions(upcomingToday)
        setRecentActivity(sortedActivities)

      } catch (error) {
        console.error('Error fetching dashboard data:', error)
        toast.error('Failed to load dashboard data')
      } finally {
        setDataLoading(false)
      }
    }

    // Only load dashboard data after user and profile are loaded
    if (user?.uid && userProfile) {
      fetchDashboardData()
    }
  }, [user?.uid, userProfile])

  const handleLogout = async () => {
    try {
      await logout()
      toast.success('Logged out successfully')
      navigate('/login')
    } catch (error) {
      toast.error('Error logging out')
    }
  }

  const formatTime = (timeData) => {
    if (!timeData) return 'N/A'
    const date = new Date(timeData.seconds ? timeData.seconds * 1000 : timeData)
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    })
  }

  const formatRelativeTime = (timeData) => {
    if (!timeData) return 'N/A'
    const date = new Date(timeData.seconds ? timeData.seconds * 1000 : timeData)
    const now = new Date()
    const diffInHours = Math.floor((now - date) / (1000 * 60 * 60))
    
    if (diffInHours < 1) return 'Just now'
    if (diffInHours < 24) return `${diffInHours} hours ago`
    const diffInDays = Math.floor(diffInHours / 24)
    if (diffInDays === 1) return '1 day ago'
    return `${diffInDays} days ago`
  }

  const quickActions = [
    {
      title: 'Add New Client',
      description: 'Invite a new client to your training program',
      icon: '👤',
      action: () => navigate('/trainer/clients/new'),
      color: 'bg-blue-500'
    },
    {
      title: 'Schedule Session',
      description: 'Book a new training session with a client',
      icon: '📅',
      action: () => navigate('/trainer/sessions/new'),
      color: 'bg-green-500'
    },
    {
      title: 'Send Message',
      description: 'Send SMS or email to your clients',
      icon: '💬',
      action: () => navigate('/trainer/communications'),
      color: 'bg-purple-500'
    },
    {
      title: 'Create Invoice',
      description: 'Generate and send invoices to clients',
      icon: '📄',
      action: () => navigate('/trainer/invoicing'),
      color: 'bg-orange-500'
    }
  ]

  // Show loading state while authentication is loading OR userProfile is not yet loaded
  // Use defensive approach - wait for both user and userProfile to be available
  if (loading || !user || !userProfile) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading your dashboard...</p>
          {!loading && user && !userProfile && (
            <p className="text-sm text-gray-500 mt-2">
              Setting up your profile...
            </p>
          )}
        </div>
      </div>
    )
  }

  // Additional check to ensure we have the right user role
  if (userProfile && userProfile.role !== 'trainer') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 mb-4">
            <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h2>
          <p className="text-gray-600 mb-4">This dashboard is only available for trainer accounts.</p>
          <button 
            onClick={() => navigate('/dashboard')}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    )
  }

  if (dataLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-6">
            <div>
              <h1 className="text-3xl font-bold">
                Good afternoon, {userProfile?.name || user?.displayName || user?.email?.split('@')[0] || 'Trainer'}!
              </h1>
              <p className="text-blue-100 mt-1">
                You have {stats.todaySessions} sessions scheduled for today
              </p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold">${stats.monthlyRevenue}</div>
              <div className="text-sm text-blue-100">Monthly Revenue</div>
              <button
                onClick={handleLogout}
                className="mt-2 px-4 py-2 bg-white/10 text-white text-sm rounded-lg hover:bg-white/20 transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 bg-blue-100 rounded-lg">
                <span className="text-2xl">👥</span>
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Total Clients</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalClients}</p>
                <p className="text-xs text-gray-500">+2 from last month</p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 bg-green-100 rounded-lg">
                <span className="text-2xl">✅</span>
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Active Clients</p>
                <p className="text-2xl font-bold text-gray-900">{stats.activeClients}</p>
                <p className="text-xs text-gray-500">+1 from last week</p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 bg-orange-100 rounded-lg">
                <span className="text-2xl">📅</span>
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Today's Sessions</p>
                <p className="text-2xl font-bold text-gray-900">{stats.todaySessions}</p>
                <p className="text-xs text-gray-500">Next at {upcomingSessions[0] ? formatTime(upcomingSessions[0].scheduledTime) : 'N/A'}</p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
            <div className="flex items-center">
              <div className="p-3 bg-purple-100 rounded-lg">
                <span className="text-2xl">📊</span>
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">This Week</p>
                <p className="text-2xl font-bold text-gray-900">{stats.thisWeekSessions}</p>
                <p className="text-xs text-gray-500">5 remaining</p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* Upcoming Sessions */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Upcoming Sessions</h2>
                <button
                  onClick={() => navigate('/trainer/sessions')}
                  className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                >
                  View all
                </button>
              </div>
              
              {upcomingSessions.length > 0 ? (
                <div className="space-y-3">
                  {upcomingSessions.map((session) => (
                    <div key={session.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                          <span className="text-xs font-medium text-blue-600">
                            {session.title?.substring(0, 2).toUpperCase() || 'TR'}
                          </span>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-900">{session.title}</p>
                          <p className="text-xs text-gray-600">{session.sessionType} • {session.duration || 60} minutes</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium text-gray-900">{formatTime(session.scheduledTime)}</p>
                        <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          session.status === 'confirmed' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                        }`}>
                          {session.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <span className="text-4xl mb-2 block">📅</span>
                  <p className="text-gray-500">No sessions scheduled for today</p>
                </div>
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent Activity</h2>
              
              {recentActivity.length > 0 ? (
                <div className="space-y-4">
                  {recentActivity.map((activity) => (
                    <div key={activity.id} className="flex items-center space-x-4">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${activity.color}`}>
                        <span className="text-sm font-medium">{activity.icon}</span>
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-gray-900">{activity.title}</p>
                        <p className="text-sm text-gray-600">{activity.description}</p>
                      </div>
                      <div className="text-sm text-gray-500">{formatRelativeTime(activity.time)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <span className="text-4xl mb-2 block">📈</span>
                  <p className="text-gray-500">No recent activity</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {quickActions.map((action, index) => (
              <button
                key={index}
                onClick={action.action}
                className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md transition-shadow border border-gray-100 text-left group"
              >
                <div className={`w-12 h-12 rounded-lg ${action.color} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                  <span className="text-2xl">{action.icon}</span>
                </div>
                <h3 className="font-semibold text-gray-900 mb-2">{action.title}</h3>
                <p className="text-sm text-gray-600">{action.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default TrainerDashboard 