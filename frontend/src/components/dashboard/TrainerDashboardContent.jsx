import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../ui/NotificationSystem';
import { DashboardSkeleton } from '../ui/SkeletonLoader';
import LoadingSpinner from '../ui/LoadingSpinner';
import { ErrorDisplay } from '../ui/ErrorBoundary';

const TrainerDashboardContent = () => {
  const { user, userProfile, loading } = useAuth();
  const navigate = useNavigate();
  const notification = useNotification();
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    totalClients: 0,
    activeClients: 0,
    todaySessions: 0,
    thisWeekSessions: 0,
    monthlyRevenue: 0,
    pendingInvoices: 0
  });
  const [upcomingSessions, setUpcomingSessions] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);

  // Monitor profile loading for debugging
  useEffect(() => {
    console.log('TrainerDashboardContent Profile Status:', {
      user: !!user,
      userProfile: !!userProfile,
      userProfileName: userProfile?.name,
      userDisplayName: user?.displayName,
      userEmail: user?.email
    });
    
    if (user && userProfile && userProfile.name) {
      console.log('✅ Profile fully loaded with name:', userProfile.name);
    } else if (!user) {
      console.log('❌ No user');
    } else if (user && !userProfile) {
      console.log('⏳ User exists but no profile yet');
    } else if (user && userProfile && !userProfile.name) {
      console.log('⚠️ User and profile exist but no name');
    }
  }, [user, userProfile]);

  // Simulate data loading
  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        setDataLoading(true);
        setError(null);
        
        // Simulate API call delay
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        // Mock data - in real app, this would come from API
        setStats({
          totalClients: 24,
          activeClients: 18,
          todaySessions: 3,
          thisWeekSessions: 12,
          monthlyRevenue: 4250,
          pendingInvoices: 3
        });

        setUpcomingSessions([
          {
            id: 1,
            clientName: 'Sarah Johnson',
            time: '10:00 AM',
            duration: '1 hour',
            type: 'Personal Training',
            status: 'confirmed',
            avatar: 'SJ'
          },
          {
            id: 2,
            clientName: 'Mike Chen',
            time: '2:00 PM',
            duration: '45 minutes',
            type: 'HIIT Session',
            status: 'pending',
            avatar: 'MC'
          },
          {
            id: 3,
            clientName: 'Emily Davis',
            time: '4:30 PM',
            duration: '1 hour',
            type: 'Strength Training',
            status: 'confirmed',
            avatar: 'ED'
          }
        ]);

        setRecentActivity([
          {
            id: 1,
            type: 'client_joined',
            message: 'New client registration',
            details: 'John Doe joined your training program',
            time: '2 hours ago',
            icon: '👤',
            color: 'bg-blue-100 text-blue-600'
          },
          {
            id: 2,
            type: 'session_completed',
            message: 'Session completed',
            details: 'Training session with Sarah Johnson',
            time: '5 hours ago',
            icon: '✅',
            color: 'bg-green-100 text-green-600'
          },
          {
            id: 3,
            type: 'invoice_paid',
            message: 'Payment received',
            details: '$150 payment from Mike Chen',
            time: '1 day ago',
            icon: '💰',
            color: 'bg-yellow-100 text-yellow-600'
          },
          {
            id: 4,
            type: 'message_sent',
            message: 'Message sent',
            details: 'Reminder sent to 5 clients',
            time: '2 days ago',
            icon: '📧',
            color: 'bg-purple-100 text-purple-600'
          }
        ]);

      } catch (err) {
        setError(err);
        notification.error('Failed to load dashboard data');
      } finally {
        setDataLoading(false);
      }
    };

    // Only load dashboard data after user and profile are available
    if (user && userProfile) {
      loadDashboardData();
    }
  }, [notification, user, userProfile]);

  // Show loading state while authentication is loading OR userProfile is not yet loaded
  // Use a more defensive approach - wait for both user and userProfile to be available
  if (loading || !user || !userProfile) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  const handleQuickAction = async (action, actionName) => {
    try {
      const loadingId = notification.loading(`${actionName}...`);
      
      // Simulate action processing
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      notification.removeNotification(loadingId);
      action();
      notification.success(`${actionName} completed successfully`);
    } catch (error) {
      notification.error(`Failed to ${actionName.toLowerCase()}`);
    }
  };

  const quickActions = [
    {
      title: 'Add New Client',
      description: 'Invite a new client to your training program',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      ),
      action: () => handleQuickAction(() => navigate('/trainer/clients/new'), 'Add Client'),
      color: 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700'
    },
    {
      title: 'Schedule Session',
      description: 'Book a new training session with a client',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
      action: () => handleQuickAction(() => navigate('/trainer/sessions/new'), 'Schedule Session'),
      color: 'bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700'
    },
    {
      title: 'Send Message',
      description: 'Send SMS or email to your clients',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      ),
      action: () => handleQuickAction(() => navigate('/trainer/communications/new'), 'Send Message'),
      color: 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700'
    },
    {
      title: 'Create Invoice',
      description: 'Generate and send invoices to clients',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
      action: () => handleQuickAction(() => navigate('/trainer/invoicing/new'), 'Create Invoice'),
      color: 'bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700'
    }
  ];

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const handleRetry = () => {
    setError(null);
    setDataLoading(true);
    // Trigger data reload
    window.location.reload();
  };

  if (dataLoading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <ErrorDisplay 
        error={error} 
        onRetry={handleRetry}
        title="Failed to load dashboard"
        message="Unable to load your dashboard data. Please try again."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl p-6 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold mb-2">
              {getGreeting()}, {userProfile?.name || user?.displayName || user?.email?.split('@')[0] || 'Trainer'}!
            </h2>
            <p className="text-blue-100">
              You have {stats.todaySessions} sessions scheduled for today
            </p>
          </div>
          <div className="hidden md:block">
            <div className="bg-white/10 backdrop-blur-sm rounded-lg p-4">
              <div className="text-center">
                <div className="text-2xl font-bold">${stats.monthlyRevenue}</div>
                <div className="text-sm text-blue-100">Monthly Revenue</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Total Clients</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{stats.totalClients}</p>
            </div>
            <div className="bg-blue-100 rounded-full p-3">
              <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-4 flex items-center">
            <span className="text-green-600 text-sm font-medium">+2</span>
            <span className="text-gray-600 text-sm ml-2">from last month</span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Active Clients</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{stats.activeClients}</p>
            </div>
            <div className="bg-green-100 rounded-full p-3">
              <svg className="w-6 h-6 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-4 flex items-center">
            <span className="text-green-600 text-sm font-medium">+1</span>
            <span className="text-gray-600 text-sm ml-2">from last week</span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Today's Sessions</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{stats.todaySessions}</p>
            </div>
            <div className="bg-orange-100 rounded-full p-3">
              <svg className="w-6 h-6 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-4 flex items-center">
            <span className="text-orange-600 text-sm font-medium">Next at 10:00 AM</span>
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">This Week</p>
              <p className="text-3xl font-bold text-gray-900 mt-1">{stats.thisWeekSessions}</p>
            </div>
            <div className="bg-purple-100 rounded-full p-3">
              <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
          </div>
          <div className="mt-4 flex items-center">
            <span className="text-purple-600 text-sm font-medium">5 remaining</span>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Sessions */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-6 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">Upcoming Sessions</h3>
                <button
                  onClick={() => navigate('/trainer/sessions')}
                  className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                >
                  View all
                </button>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-4">
                {upcomingSessions.map((session) => (
                  <div key={session.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-4">
                      <div className="bg-gradient-to-r from-blue-600 to-purple-600 w-10 h-10 rounded-full flex items-center justify-center">
                        <span className="text-white font-medium text-sm">{session.avatar}</span>
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{session.clientName}</p>
                        <p className="text-sm text-gray-600">{session.type} • {session.duration}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-gray-900">{session.time}</p>
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        session.status === 'confirmed' 
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        {session.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-6 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">Recent Activity</h3>
            </div>
            <div className="p-6">
              <div className="space-y-4">
                {recentActivity.map((activity) => (
                  <div key={activity.id} className="flex items-start space-x-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${activity.color}`}>
                      <span className="text-sm">{activity.icon}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{activity.message}</p>
                      <p className="text-sm text-gray-600 truncate">{activity.details}</p>
                      <p className="text-xs text-gray-500 mt-1">{activity.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        <div className="p-6 border-b border-gray-100">
          <h3 className="text-lg font-semibold text-gray-900">Quick Actions</h3>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {quickActions.map((action, index) => (
              <button
                key={index}
                onClick={action.action}
                className={`
                  ${action.color} text-white p-6 rounded-lg 
                  transition-all duration-200 transform hover:scale-105 
                  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
                  shadow-sm hover:shadow-md
                `}
              >
                <div className="flex items-center justify-center w-12 h-12 bg-white/20 rounded-lg mb-4 mx-auto">
                  {action.icon}
                </div>
                <h4 className="font-semibold text-white mb-2">{action.title}</h4>
                <p className="text-sm text-white/80">{action.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TrainerDashboardContent; 