import React, { useState } from 'react';
import {
  DocumentTextIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  CreditCardIcon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationCircleIcon
} from '@heroicons/react/24/outline';

const ClientInvoices = () => {
  const [selectedStatus, setSelectedStatus] = useState('all');

  // Mock data - will be replaced with real data
  const mockInvoices = [
    {
      id: 1,
      number: 'INV-2024-001',
      date: '2024-07-15',
      dueDate: '2024-07-20',
      amount: 120.00,
      status: 'due',
      description: 'Personal Training Sessions - July 2024',
      items: [
        { description: 'Personal Training Session', quantity: 4, rate: 30.00 }
      ]
    },
    {
      id: 2,
      number: 'INV-2024-002',
      date: '2024-07-10',
      dueDate: '2024-07-25',
      amount: 60.00,
      status: 'upcoming',
      description: 'Nutrition Consultation',
      items: [
        { description: 'Nutrition Consultation', quantity: 1, rate: 60.00 }
      ]
    },
    {
      id: 3,
      number: 'INV-2024-003',
      date: '2024-06-15',
      dueDate: '2024-06-20',
      amount: 150.00,
      status: 'paid',
      description: 'Personal Training Sessions - June 2024',
      items: [
        { description: 'Personal Training Session', quantity: 5, rate: 30.00 }
      ]
    }
  ];

  const getStatusColor = (status) => {
    switch (status) {
      case 'paid':
        return 'bg-green-100 text-green-800';
      case 'due':
        return 'bg-red-100 text-red-800';
      case 'upcoming':
        return 'bg-yellow-100 text-yellow-800';
      case 'overdue':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'paid':
        return CheckCircleIcon;
      case 'due':
        return ExclamationCircleIcon;
      case 'upcoming':
        return ClockIcon;
      case 'overdue':
        return ExclamationCircleIcon;
      default:
        return DocumentTextIcon;
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const filteredInvoices = selectedStatus === 'all' 
    ? mockInvoices 
    : mockInvoices.filter(invoice => invoice.status === selectedStatus);

  const statusCounts = {
    all: mockInvoices.length,
    due: mockInvoices.filter(inv => inv.status === 'due').length,
    upcoming: mockInvoices.filter(inv => inv.status === 'upcoming').length,
    paid: mockInvoices.filter(inv => inv.status === 'paid').length
  };

  const InvoiceCard = ({ invoice }) => {
    const StatusIcon = getStatusIcon(invoice.status);
    
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-semibold text-gray-900">{invoice.number}</h3>
              <div className="flex items-center space-x-2">
                <StatusIcon className="h-4 w-4 text-gray-400" />
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(invoice.status)}`}>
                  {invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1)}
                </span>
              </div>
            </div>
            
            <p className="text-sm text-gray-600 mb-3">{invoice.description}</p>
            
            <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
              <div>
                <span className="font-medium">Issue Date:</span> {formatDate(invoice.date)}
              </div>
              <div>
                <span className="font-medium">Due Date:</span> {formatDate(invoice.dueDate)}
              </div>
              <div>
                <span className="font-medium">Amount:</span> ${invoice.amount.toFixed(2)}
              </div>
              <div>
                <span className="font-medium">Status:</span> 
                <span className={`ml-1 ${invoice.status === 'due' ? 'text-red-600' : 'text-gray-600'}`}>
                  {invoice.status === 'due' ? 'Payment Due' : 
                   invoice.status === 'upcoming' ? 'Upcoming' : 'Paid'}
                </span>
              </div>
            </div>
          </div>
        </div>
        
        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="flex space-x-2">
            <button className="flex items-center px-3 py-2 bg-gray-100 text-gray-700 rounded-md text-sm font-medium hover:bg-gray-200 transition-colors">
              <EyeIcon className="h-4 w-4 mr-2" />
              View
            </button>
            <button className="flex items-center px-3 py-2 bg-gray-100 text-gray-700 rounded-md text-sm font-medium hover:bg-gray-200 transition-colors">
              <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
              Download
            </button>
            {invoice.status === 'due' && (
              <button className="flex items-center px-3 py-2 bg-blue-500 text-white rounded-md text-sm font-medium hover:bg-blue-600 transition-colors">
                <CreditCardIcon className="h-4 w-4 mr-2" />
                Pay Now
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">My Invoices</h1>
        <p className="text-gray-600 mt-1">View and manage your billing history</p>
      </div>

      {/* Status Filter */}
      <div className="mb-6">
        <nav className="flex space-x-8">
          <button
            onClick={() => setSelectedStatus('all')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedStatus === 'all'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            All ({statusCounts.all})
          </button>
          <button
            onClick={() => setSelectedStatus('due')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedStatus === 'due'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Due ({statusCounts.due})
          </button>
          <button
            onClick={() => setSelectedStatus('upcoming')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedStatus === 'upcoming'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Upcoming ({statusCounts.upcoming})
          </button>
          <button
            onClick={() => setSelectedStatus('paid')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              selectedStatus === 'paid'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Paid ({statusCounts.paid})
          </button>
        </nav>
      </div>

      {/* Invoices List */}
      <div className="space-y-4">
        {filteredInvoices.length > 0 ? (
          filteredInvoices.map((invoice) => (
            <InvoiceCard key={invoice.id} invoice={invoice} />
          ))
        ) : (
          <div className="text-center py-12">
            <DocumentTextIcon className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No {selectedStatus === 'all' ? '' : selectedStatus} invoices
            </h3>
            <p className="text-gray-500">
              {selectedStatus === 'all' 
                ? "You don't have any invoices yet." 
                : `You don't have any ${selectedStatus} invoices.`}
            </p>
          </div>
        )}
      </div>

      {/* Payment Summary */}
      {filteredInvoices.length > 0 && (
        <div className="mt-8 bg-gray-50 rounded-lg p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Payment Summary</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-gray-900">
                ${mockInvoices.reduce((sum, inv) => sum + inv.amount, 0).toFixed(2)}
              </div>
              <div className="text-sm text-gray-500">Total Billed</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600">
                ${mockInvoices.filter(inv => inv.status === 'paid').reduce((sum, inv) => sum + inv.amount, 0).toFixed(2)}
              </div>
              <div className="text-sm text-gray-500">Paid</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-red-600">
                ${mockInvoices.filter(inv => inv.status === 'due').reduce((sum, inv) => sum + inv.amount, 0).toFixed(2)}
              </div>
              <div className="text-sm text-gray-500">Outstanding</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClientInvoices; 