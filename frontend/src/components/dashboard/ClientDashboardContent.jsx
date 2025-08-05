import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  CalendarIcon,
  ChatBubbleLeftIcon,
  DocumentTextIcon,
  ClockIcon,
  CheckCircleIcon,
  UserIcon,
  HeartIcon,
  TrophyIcon,
  FireIcon,
  MapPinIcon,
  VideoCameraIcon,
  ArrowRightIcon,
  PlayIcon,
  StarIcon,
  BoltIcon,
  ChartBarIcon,
  PlusIcon
} from '@heroicons/react/24/outline';

const ClientDashboardContent = () => {
  const { user, userProfile, loading } = useAuth();
  const navigate = useNavigate();
  // Show loading state while authentication is loading OR userProfile is not yet loaded
  // Use a more defensive approach - wait for both user and userProfile to be available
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
    );
  }

  // Additional check to ensure we have the right user role
  if (userProfile && userProfile.role !== 'client') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="text-red-600 mb-4">
            <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h2>
          <p className="text-gray-600 mb-4">This dashboard is only available for client accounts.</p>
          <button 
            onClick={() => navigate('/dashboard')}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }
  
  // Mock data - will be replaced with real data from context/API
  const mockData = {
    user: {
      name: 'John Doe',
      memberSince: '2024-01-15',
      avatar: null,
      level: 'Intermediate',
      streak: 7
    },
    nextAppointment: {
      date: '2024-07-17',
      time: '10:00 AM',
      duration: '1 hour',
      trainer: 'Sarah Johnson',
      type: 'Personal Training',
      location: 'Gym Studio A',
      mode: 'in-person'
    },
    recentMessages: [
      {
        id: 1,
        sender: 'Sarah Johnson',
        message: 'Great workout today! Remember to focus on form over speed.',
        timestamp: '2 hours ago',
        unread: true
      },
      {
        id: 2,
        sender: 'Sarah Johnson',
        message: 'Your next session is tomorrow at 10 AM. See you there!',
        timestamp: '1 day ago',
        unread: false
      }
    ],
    outstandingInvoices: [
      {
        id: 1,
        number: 'INV-2024-001',
        amount: '$120.00',
        dueDate: '2024-07-20',
        status: 'due',
        description: 'Personal Training Sessions - July 2024'
      }
    ],
    stats: {
      totalSessions: 24,
      thisWeek: 3,
      nextGoal: 'Lose 5 lbs',
      streakDays: 7,
      completedWorkouts: 18,
      caloriesBurned: 2340,
      progressPercent: 68
    },
    recentProgress: [
      {
        type: 'Weight',
        value: '175 lbs',
        change: '-2 lbs',
        trend: 'down',
        date: '2024-01-15'
      },
      {
        type: 'Body Fat',
        value: '18%',
        change: '-1%',
        trend: 'down',
        date: '2024-01-15'
      },
      {
        type: 'Muscle Mass',
        value: '140 lbs',
        change: '+1 lb',
        trend: 'up',
        date: '2024-01-15'
      }
    ]
  };


  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const quickActions = [
    {
      name: 'Book Session',
      description: 'Schedule your next workout',
      icon: CalendarIcon,
      color: 'from-blue-500 to-blue-600',
      hoverColor: 'from-blue-600 to-blue-700',
      href: '/client/appointments',
      action: () => navigate('/client/appointments')
    },
    {
      name: 'View Progress',
      description: 'Track your fitness journey',
      icon: ChartBarIcon,
      color: 'from-green-500 to-green-600',
      hoverColor: 'from-green-600 to-green-700',
      href: '/client/progress',
      action: () => navigate('/client/progress')
    },
    {
      name: 'Message Trainer',
      description: 'Get expert guidance',
      icon: ChatBubbleLeftIcon,
      color: 'from-purple-500 to-purple-600',
      hoverColor: 'from-purple-600 to-purple-700',
      href: '/client/messages',
      action: () => navigate('/client/messages')
    },
    {
      name: 'View Workouts',
      description: 'Access your training plan',
      icon: PlayIcon,
      color: 'from-orange-500 to-orange-600',
      hoverColor: 'from-orange-600 to-orange-700',
      href: '/client/workouts',
      action: () => navigate('/client/workouts')
    }
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Modern Hero Section */}
      <div className="relative overflow-hidden">
        {/* Background Pattern */}
        <div className="absolute inset-0 bg-gradient-to-br from-blue-600 via-purple-600 to-indigo-700"></div>
        <div className="absolute inset-0 bg-black/20"></div>
        <div className="absolute inset-0" style={{
          backgroundImage: 'url("data:image/svg+xml,%3Csvg width="60" height="60" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg"%3E%3Cg fill="none" fill-rule="evenodd"%3E%3Cg fill="%23ffffff" fill-opacity="0.1"%3E%3Ccircle cx="30" cy="30" r="4"/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")',
        }}></div>
        
        <div className="relative px-4 py-12 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <div className="text-center">
              <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
                {getGreeting()}, {userProfile?.name || user?.displayName || user?.email?.split('@')[0] || 'User'}! 
                <span className="ml-3 text-3xl">💪</span>
              </h1>
              <p className="text-xl text-blue-100 mb-6">
                Ready to crush your fitness goals today?
              </p>
              <div className="flex items-center justify-center space-x-8 text-white/90">
                <div className="text-center">
                  <div className="flex items-center justify-center w-12 h-12 bg-white/20 rounded-full mb-2">
                    <FireIcon className="h-6 w-6" />
                  </div>
                  <div className="text-2xl font-bold">{mockData.stats.streakDays}</div>
                  <div className="text-sm">Day Streak</div>
                </div>
                <div className="text-center">
                  <div className="flex items-center justify-center w-12 h-12 bg-white/20 rounded-full mb-2">
                    <TrophyIcon className="h-6 w-6" />
                  </div>
                  <div className="text-2xl font-bold">{mockData.stats.totalSessions}</div>
                  <div className="text-sm">Total Sessions</div>
                </div>
                <div className="text-center">
                  <div className="flex items-center justify-center w-12 h-12 bg-white/20 rounded-full mb-2">
                    <BoltIcon className="h-6 w-6" />
                  </div>
                  <div className="text-2xl font-bold">{mockData.stats.caloriesBurned}</div>
                  <div className="text-sm">Calories Burned</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-10">
        {/* Quick Actions - Modern Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {quickActions.map((action) => (
            <div
              key={action.name}
              onClick={action.action}
              className="group relative bg-white rounded-2xl p-6 shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105 cursor-pointer"
            >
              <div className={`absolute inset-0 bg-gradient-to-r ${action.color} rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300`}></div>
              <div className="relative z-10">
                <div className={`inline-flex items-center justify-center w-12 h-12 bg-gradient-to-r ${action.color} rounded-xl mb-4 group-hover:bg-white/20 transition-all duration-300`}>
                  <action.icon className="h-6 w-6 text-white" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 group-hover:text-white mb-2 transition-colors duration-300">
                  {action.name}
                </h3>
                <p className="text-sm text-gray-600 group-hover:text-white/90 transition-colors duration-300">
                  {action.description}
                </p>
                <ArrowRightIcon className="h-4 w-4 text-gray-400 group-hover:text-white/90 mt-2 transition-colors duration-300" />
              </div>
            </div>
          ))}
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column - Next Session & Progress */}
          <div className="lg:col-span-2 space-y-6">
            {/* Next Session Card */}
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">Next Session</h2>
                  <p className="text-gray-600">Get ready for your workout</p>
                </div>
                <div className="bg-blue-50 p-3 rounded-full">
                  <CalendarIcon className="h-6 w-6 text-blue-600" />
                </div>
              </div>
              
              {mockData.nextAppointment ? (
                <div className="space-y-4">
                  <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg font-semibold text-gray-900">
                        {mockData.nextAppointment.type}
                      </h3>
                      <span className="px-3 py-1 bg-green-100 text-green-800 text-xs font-medium rounded-full">
                        Confirmed
                      </span>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div className="flex items-center text-gray-600">
                        <ClockIcon className="h-4 w-4 mr-2" />
                        {new Date(mockData.nextAppointment.date).toLocaleDateString('en-US', { 
                          weekday: 'short', 
                          month: 'short', 
                          day: 'numeric' 
                        })} at {mockData.nextAppointment.time}
                      </div>
                      <div className="flex items-center text-gray-600">
                        <UserIcon className="h-4 w-4 mr-2" />
                        {mockData.nextAppointment.trainer}
                      </div>
                      <div className="flex items-center text-gray-600">
                        <MapPinIcon className="h-4 w-4 mr-2" />
                        {mockData.nextAppointment.location}
                      </div>
                      <div className="flex items-center text-gray-600">
                        <ClockIcon className="h-4 w-4 mr-2" />
                        {mockData.nextAppointment.duration}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex space-x-3">
                    <button className="flex-1 bg-gradient-to-r from-blue-500 to-purple-500 text-white py-3 px-4 rounded-xl font-medium hover:from-blue-600 hover:to-purple-600 transition-all duration-200 shadow-lg">
                      Join Session
                    </button>
                    <button className="flex-1 bg-gray-100 text-gray-700 py-3 px-4 rounded-xl font-medium hover:bg-gray-200 transition-colors duration-200">
                      Reschedule
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <div className="bg-gray-100 rounded-full p-4 w-16 h-16 mx-auto mb-4">
                    <CalendarIcon className="h-8 w-8 text-gray-400" />
                  </div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">No upcoming sessions</h3>
                  <p className="text-gray-600 mb-4">Book your next workout session</p>
                  <button 
                    onClick={() => navigate('/client/appointments')}
                    className="bg-gradient-to-r from-blue-500 to-purple-500 text-white py-2 px-6 rounded-xl font-medium hover:from-blue-600 hover:to-purple-600 transition-all duration-200"
                  >
                    Book Session
                  </button>
                </div>
              )}
            </div>

            {/* Progress Overview */}
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">Your Progress</h2>
                  <p className="text-gray-600">Keep up the great work!</p>
                </div>
                <div className="bg-green-50 p-3 rounded-full">
                  <ChartBarIcon className="h-6 w-6 text-green-600" />
                </div>
              </div>
              
              <div className="space-y-4">
                {mockData.recentProgress.map((progress, index) => (
                  <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                    <div className="flex items-center space-x-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                        progress.trend === 'up' ? 'bg-green-100' : 'bg-blue-100'
                      }`}>
                        {progress.trend === 'up' ? (
                          <TrophyIcon className="h-5 w-5 text-green-600" />
                        ) : (
                          <HeartIcon className="h-5 w-5 text-blue-600" />
                        )}
                      </div>
                      <div>
                        <div className="font-medium text-gray-900">{progress.type}</div>
                        <div className="text-sm text-gray-600">{progress.date}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-semibold text-gray-900">{progress.value}</div>
                      <div className={`text-sm font-medium ${
                        progress.trend === 'up' ? 'text-green-600' : 'text-blue-600'
                      }`}>
                        {progress.change}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column - Messages & Invoices */}
          <div className="space-y-6">
            {/* Recent Messages */}
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Messages</h2>
                  <p className="text-sm text-gray-600">From your trainer</p>
                </div>
                <div className="relative">
                  <div className="bg-purple-50 p-2 rounded-full">
                    <ChatBubbleLeftIcon className="h-5 w-5 text-purple-600" />
                  </div>
                  {mockData.recentMessages.some(msg => msg.unread) && (
                    <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full"></div>
                  )}
                </div>
              </div>
              
              <div className="space-y-3">
                {mockData.recentMessages.slice(0, 3).map((message) => (
                  <div key={message.id} className={`p-4 rounded-xl border-l-4 ${
                    message.unread ? 'bg-purple-50 border-purple-400' : 'bg-gray-50 border-gray-200'
                  }`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-900">{message.sender}</span>
                      <span className="text-xs text-gray-500">{message.timestamp}</span>
                    </div>
                    <p className="text-sm text-gray-600 line-clamp-2">{message.message}</p>
                  </div>
                ))}
              </div>
              
              <button 
                onClick={() => navigate('/client/messages')}
                className="w-full mt-4 text-purple-600 text-sm font-medium hover:text-purple-700 transition-colors duration-200"
              >
                View all messages →
              </button>
            </div>

            {/* Outstanding Invoices */}
            <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Invoices</h2>
                  <p className="text-sm text-gray-600">Outstanding payments</p>
                </div>
                <div className="bg-orange-50 p-2 rounded-full">
                  <DocumentTextIcon className="h-5 w-5 text-orange-600" />
                </div>
              </div>
              
              <div className="space-y-3">
                {mockData.outstandingInvoices.map((invoice) => (
                  <div key={invoice.id} className="p-4 bg-orange-50 rounded-xl border border-orange-200">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-900">{invoice.number}</span>
                      <span className="px-2 py-1 bg-orange-100 text-orange-800 text-xs font-medium rounded-full">
                        Due
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{invoice.description}</p>
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-semibold text-gray-900">{invoice.amount}</span>
                      <span className="text-xs text-gray-500">
                        Due {new Date(invoice.dueDate).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric' 
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              
              <button 
                onClick={() => navigate('/client/invoices')}
                className="w-full mt-4 bg-gradient-to-r from-orange-500 to-red-500 text-white py-2 px-4 rounded-xl font-medium hover:from-orange-600 hover:to-red-600 transition-all duration-200"
              >
                Pay Now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClientDashboardContent; 