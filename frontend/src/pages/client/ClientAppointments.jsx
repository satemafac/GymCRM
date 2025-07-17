import React, { useState } from 'react';
import {
  CalendarIcon,
  ClockIcon,
  UserIcon,
  MapPinIcon,
  PlusIcon,
  EllipsisVerticalIcon,
  CheckCircleIcon,
  XMarkIcon,
  VideoCameraIcon
} from '@heroicons/react/24/outline';

const ClientAppointments = () => {
  const [selectedView, setSelectedView] = useState('upcoming');

  // Mock data - will be replaced with real data
  const mockAppointments = {
    upcoming: [
      {
        id: 1,
        date: '2024-07-17',
        time: '10:00 AM',
        duration: '1 hour',
        trainer: 'Sarah Johnson',
        type: 'Personal Training',
        location: 'Gym Studio A',
        mode: 'in-person',
        status: 'confirmed'
      },
      {
        id: 2,
        date: '2024-07-19',
        time: '2:00 PM',
        duration: '45 minutes',
        trainer: 'Sarah Johnson',
        type: 'Nutrition Consultation',
        location: 'Online',
        mode: 'zoom',
        status: 'confirmed'
      },
      {
        id: 3,
        date: '2024-07-22',
        time: '9:00 AM',
        duration: '1 hour',
        trainer: 'Sarah Johnson',
        type: 'Personal Training',
        location: 'Gym Studio B',
        mode: 'in-person',
        status: 'pending'
      }
    ],
    past: [
      {
        id: 4,
        date: '2024-07-15',
        time: '10:00 AM',
        duration: '1 hour',
        trainer: 'Sarah Johnson',
        type: 'Personal Training',
        location: 'Gym Studio A',
        mode: 'in-person',
        status: 'completed'
      },
      {
        id: 5,
        date: '2024-07-12',
        time: '2:00 PM',
        duration: '1 hour',
        trainer: 'Sarah Johnson',
        type: 'Personal Training',
        location: 'Gym Studio A',
        mode: 'in-person',
        status: 'completed'
      }
    ]
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'confirmed':
        return 'bg-green-100 text-green-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'completed':
        return 'bg-blue-100 text-blue-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const isUpcoming = (dateString, timeString) => {
    const appointmentDateTime = new Date(`${dateString} ${timeString}`);
    return appointmentDateTime > new Date();
  };

  const AppointmentCard = ({ appointment }) => (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-lg font-semibold text-gray-900">{appointment.type}</h3>
            <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(appointment.status)}`}>
              {appointment.status.charAt(0).toUpperCase() + appointment.status.slice(1)}
            </span>
          </div>
          
          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex items-center">
              <CalendarIcon className="h-4 w-4 mr-2" />
              <span>{formatDate(appointment.date)}</span>
            </div>
            
            <div className="flex items-center">
              <ClockIcon className="h-4 w-4 mr-2" />
              <span>{appointment.time} ({appointment.duration})</span>
            </div>
            
            <div className="flex items-center">
              <UserIcon className="h-4 w-4 mr-2" />
              <span>with {appointment.trainer}</span>
            </div>
            
            <div className="flex items-center">
              {appointment.mode === 'zoom' ? (
                <VideoCameraIcon className="h-4 w-4 mr-2" />
              ) : (
                <MapPinIcon className="h-4 w-4 mr-2" />
              )}
              <span>{appointment.location}</span>
            </div>
          </div>
        </div>
        
        <div className="ml-4">
          <button className="p-2 text-gray-400 hover:text-gray-500">
            <EllipsisVerticalIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
      
      {selectedView === 'upcoming' && (
        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="flex space-x-2">
            {appointment.mode === 'zoom' ? (
              <button className="flex-1 bg-blue-500 text-white py-2 px-4 rounded-md text-sm font-medium hover:bg-blue-600 transition-colors">
                Join Video Call
              </button>
            ) : (
              <button className="flex-1 bg-green-500 text-white py-2 px-4 rounded-md text-sm font-medium hover:bg-green-600 transition-colors">
                Check In
              </button>
            )}
            <button className="flex-1 bg-gray-100 text-gray-700 py-2 px-4 rounded-md text-sm font-medium hover:bg-gray-200 transition-colors">
              Reschedule
            </button>
            <button className="flex-1 bg-red-50 text-red-700 py-2 px-4 rounded-md text-sm font-medium hover:bg-red-100 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Appointments</h1>
          <p className="text-gray-600 mt-1">View and manage your training sessions</p>
        </div>
        <button className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500">
          <PlusIcon className="h-4 w-4 mr-2" />
          Book New Session
        </button>
      </div>

      {/* View Selector */}
      <div className="mb-6">
        <nav className="flex space-x-8">
          <button
            onClick={() => setSelectedView('upcoming')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedView === 'upcoming'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Upcoming ({mockAppointments.upcoming.length})
          </button>
          <button
            onClick={() => setSelectedView('past')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedView === 'past'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Past Sessions ({mockAppointments.past.length})
          </button>
        </nav>
      </div>

      {/* Appointments List */}
      <div className="space-y-4">
        {selectedView === 'upcoming' && mockAppointments.upcoming.length > 0 ? (
          mockAppointments.upcoming.map((appointment) => (
            <AppointmentCard key={appointment.id} appointment={appointment} />
          ))
        ) : selectedView === 'past' && mockAppointments.past.length > 0 ? (
          mockAppointments.past.map((appointment) => (
            <AppointmentCard key={appointment.id} appointment={appointment} />
          ))
        ) : (
          <div className="text-center py-12">
            <CalendarIcon className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No {selectedView} appointments
            </h3>
            <p className="text-gray-500 mb-4">
              {selectedView === 'upcoming'
                ? "You don't have any upcoming sessions scheduled."
                : "You haven't completed any sessions yet."}
            </p>
            {selectedView === 'upcoming' && (
              <button className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600">
                <PlusIcon className="h-4 w-4 mr-2" />
                Book Your First Session
              </button>
            )}
          </div>
        )}
      </div>

      {/* Quick Stats */}
      {selectedView === 'upcoming' && mockAppointments.upcoming.length > 0 && (
        <div className="mt-8 bg-blue-50 rounded-lg p-6">
          <h3 className="text-lg font-semibold text-blue-900 mb-4">Upcoming Sessions Summary</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">
                {mockAppointments.upcoming.length}
              </div>
              <div className="text-sm text-blue-800">Total Sessions</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">
                {mockAppointments.upcoming.filter(apt => apt.status === 'confirmed').length}
              </div>
              <div className="text-sm text-blue-800">Confirmed</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">
                {mockAppointments.upcoming.filter(apt => apt.mode === 'zoom').length}
              </div>
              <div className="text-sm text-blue-800">Virtual Sessions</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClientAppointments; 