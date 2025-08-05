import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../components/ui/NotificationSystem';
import clientService from '../../services/clientService';
import {
  UserPlusIcon,
  MagnifyingGlassIcon,
  AdjustmentsHorizontalIcon,
  DocumentArrowDownIcon,
  DocumentArrowUpIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon,
  XMarkIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  InformationCircleIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CloudArrowUpIcon,
  CloudArrowDownIcon
} from '@heroicons/react/24/outline';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import { useDropzone } from 'react-dropzone';
import InviteClientModal from '../../components/trainer/InviteClientModal';
import { getTrainerInvitations, resendInvitation } from '../../services/invitationService';

const TrainerClients = () => {
  const { user, userProfile, loading: authLoading } = useAuth();
  const notification = useNotification();
  
  // State management
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'name', direction: 'asc' });
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedClients, setSelectedClients] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    goals: [],
    medicalConditions: [],
    emergencyContact: {
      name: '',
      phone: '',
      relationship: ''
    }
  });

  // CSV Import/Export state
  const [csvFile, setCsvFile] = useState(null);
  const [csvValidation, setCsvValidation] = useState(null);
  const [importProgress, setImportProgress] = useState(null);
  const [exportOptions, setExportOptions] = useState({
    selectedFields: ['name', 'email', 'phone', 'dateOfBirth', 'goals', 'medicalConditions', 'isActive'],
    includeHeaders: true,
    delimiter: ',',
    filename: ''
  });

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const pageSize = 20;

  // Invitation state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [invitations, setInvitations] = useState([]);
  const [inviteModalInitialData, setInviteModalInitialData] = useState(null);

  // Load clients
  const loadClients = useCallback(async (page = 1, append = false) => {
    console.log('loadClients called:', { page, append, userUid: user?.uid, userProfile: !!userProfile });
    
    // Guard clause: Don't load clients if user is not authenticated or doesn't have uid
    if (!user?.uid) {
      console.warn('Cannot load clients: user or user.uid is not available');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      
      const options = {
        searchTerm,
        sortBy: sortConfig.key,
        sortOrder: sortConfig.direction,
        status: statusFilter,
        limit: pageSize,
        lastDoc: page > 1 ? clients[clients.length - 1]?.doc : null
      };

      const result = await clientService.getClients(user.uid, options);
      console.log('loadClients result:', result);
      
      if (append) {
        setClients(prev => [...prev, ...(result.clients || [])]);
      } else {
        setClients(result.clients || []);
      }
      
      setHasMore(result.hasMore || false);
      setCurrentPage(page);
    } catch (error) {
      console.error('Error loading clients:', error);
      
      // Check if Firebase is being blocked by ad blocker or network
      if (error.code === 'unavailable' || error.message?.includes('ERR_BLOCKED_BY_CLIENT')) {
        notification.error('Connection blocked by ad blocker or network filter. Please disable ad blockers for this site.');
      } else {
        notification.error('Failed to load clients');
      }
    } finally {
      setLoading(false);
    }
  }, [user?.uid, searchTerm, sortConfig, statusFilter, pageSize, notification]);

  // Initial load
  useEffect(() => {
    if (user?.uid && userProfile) {
      loadClients();
    }
  }, [loadClients, user?.uid, userProfile]);

  // Handle search with debouncing
  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      if (user?.uid && userProfile) {
        loadClients(1, false);
      }
    }, 300);

    return () => clearTimeout(debounceTimer);
  }, [searchTerm, sortConfig, statusFilter]);

  // Load invitations
  useEffect(() => {
    const loadInvitations = async () => {
      try {
        const invitationsList = await getTrainerInvitations();
        setInvitations(invitationsList);
      } catch (error) {
        console.error('Error loading invitations:', error);
        
        // Check if Firebase is being blocked
        if (error.code === 'unavailable' || error.message?.includes('ERR_BLOCKED_BY_CLIENT')) {
          notification.error('Connection blocked by ad blocker or network filter. Please disable ad blockers for this site.');
        } else {
          notification.error('Failed to load invitations');
        }
      }
    };

    loadInvitations();
  }, [notification]);

  const handleInvitationSent = (newInvitation) => {
    console.log('handleInvitationSent called with:', newInvitation);
    setInvitations(prev => [...prev, newInvitation]);
  };

  const handleResendInvitation = async (invitationId) => {
    try {
      const newInvitation = await resendInvitation(invitationId);
      
      if (newInvitation) {
        // Update the invitations list
        setInvitations(prev => {
          // Remove the old invitation
          const filtered = prev.filter(inv => inv.id !== invitationId);
          // Add the new invitation
          return [...filtered, newInvitation];
        });

        // Show success message
        notification.success({
          title: 'Invitation Ready',
          message: 'The invitation has been prepared for resending. Please proceed with sending the email.',
          duration: 5000
        });

        // Open the invite modal with the new invitation data
        setInviteModalInitialData(newInvitation);
        setIsInviteModalOpen(true);
      }
    } catch (error) {
      console.error('Error resending invitation:', error);
      
      if (error.message?.includes('not found')) {
        notification.error({
          title: 'Invitation Not Found',
          message: 'The invitation you are trying to resend no longer exists.',
          duration: 6000
        });
      } else {
        notification.error({
          title: 'Failed to Resend',
          message: 'There was a problem preparing the invitation for resend. Please try again.',
          duration: 6000
        });
      }
    }
  };

  // Handle sort
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // Handle client selection
  const handleClientSelection = (clientId) => {
    setSelectedClients(prev => 
      prev.includes(clientId) 
        ? prev.filter(id => id !== clientId)
        : [...prev, clientId]
    );
  };

  const handleSelectAll = () => {
    if (selectedClients.length === clients.length) {
      setSelectedClients([]);
    } else {
      setSelectedClients(clients.map(client => client.id));
    }
  };

  // Form handlers
  const resetForm = () => {
    setFormData({
      name: '',
      email: '',
      phone: '',
      dateOfBirth: '',
      goals: [],
      medicalConditions: [],
      emergencyContact: {
        name: '',
        phone: '',
        relationship: ''
      }
    });
  };

  // Handle form submission for adding clients
  const handleAddClient = async (e) => {
    e.preventDefault();
    
    if (!user?.uid) {
      notification.error('User not authenticated');
      return;
    }

    try {
      await clientService.createClient(formData, user.uid);
      notification.success('Client added successfully');
      setShowAddModal(false);
      resetForm();
      loadClients();
    } catch (error) {
      console.error('Error adding client:', error);
      notification.error('Failed to add client');
    }
  };

  const handleEditClient = async (e) => {
    e.preventDefault();
    try {
      await clientService.updateClient(selectedClient.id, formData);
      notification.success('Client updated successfully');
      setShowEditModal(false);
      resetForm();
      loadClients();
    } catch (error) {
      notification.error('Failed to update client');
    }
  };

  const handleDeleteClient = async () => {
    try {
      await clientService.deleteClient(selectedClient.id);
      notification.success('Client deleted successfully');
      setShowDeleteModal(false);
      setSelectedClient(null);
      loadClients();
    } catch (error) {
      notification.error('Failed to delete client');
    }
  };

  const openEditModal = (client) => {
    setSelectedClient(client);
    setFormData({
      name: client.name || '',
      email: client.email || '',
      phone: client.phone || '',
      dateOfBirth: client.dateOfBirth || '',
      goals: client.goals || [],
      medicalConditions: client.medicalConditions || [],
      emergencyContact: client.emergencyContact || {
        name: '',
        phone: '',
        relationship: ''
      }
    });
    setShowEditModal(true);
  };

  const openViewModal = (client) => {
    setSelectedClient(client);
    setShowViewModal(true);
  };

  const openDeleteModal = (client) => {
    setSelectedClient(client);
    setShowDeleteModal(true);
  };

  // CSV Import handlers
  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (file) {
      setCsvFile(file);
      try {
        const parsedData = await clientService.parseCSV(file);
        const validation = clientService.validateCSVData(parsedData);
        setCsvValidation(validation);
      } catch (error) {
        notification.error('Failed to parse CSV file');
        setCsvFile(null);
        setCsvValidation(null);
      }
    }
  }, [notification]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'text/csv': ['.csv'],
      'application/vnd.ms-excel': ['.csv']
    },
    maxFiles: 1
  });

  // Handle CSV import
  const handleImportClients = async (duplicateHandling = 'skip') => {
    if (!csvValidation?.validData?.length) {
      notification.error('No valid data to import');
      return;
    }

    if (!user?.uid) {
      notification.error('User not authenticated');
      return;
    }

    try {
      setImportProgress({ processed: 0, total: csvValidation.validData.length, percentage: 0 });
      
      const results = await clientService.importClients(
        csvValidation.validData,
        user.uid,
        {
          handleDuplicates: duplicateHandling,
          onProgress: setImportProgress
        }
      );

      notification.success(
        `Import completed: ${results.success} created, ${results.skipped} skipped, ${results.errors} errors`
      );
      
      setShowImportModal(false);
      setCsvFile(null);
      setCsvValidation(null);
      setImportProgress(null);
      loadClients();
    } catch (error) {
      console.error('Error importing clients:', error);
      notification.error('Failed to import clients');
      setImportProgress(null);
    }
  };

  // CSV Export handlers
  const handleExportClients = async () => {
    if (!user?.uid) {
      notification.error('User not authenticated');
      return;
    }

    try {
      const options = {
        ...exportOptions,
        filename: exportOptions.filename || `clients_export_${new Date().toISOString().split('T')[0]}.csv`
      };

      const result = await clientService.exportClients(user.uid, options);
      
      notification.success(`Exported ${result.recordCount} clients to ${result.filename}`);
      setShowExportModal(false);
    } catch (error) {
      console.error('Error exporting clients:', error);
      notification.error('Failed to export clients');
    }
  };

  // Helper function to safely format timestamps
  const formatTimestamp = (timestamp) => {
    if (!timestamp) return 'N/A';
    
    // Check if it's a Firestore timestamp with toDate method
    if (timestamp.toDate && typeof timestamp.toDate === 'function') {
      return timestamp.toDate().toLocaleDateString();
    }
    
    // Check if it's a regular Date object
    if (timestamp instanceof Date) {
      return timestamp.toLocaleDateString();
    }
    
    // Check if it's a timestamp with seconds (Firestore format)
    if (timestamp.seconds) {
      return new Date(timestamp.seconds * 1000).toLocaleDateString();
    }
    
    // Try to parse as date string
    try {
      return new Date(timestamp).toLocaleDateString();
    } catch (error) {
      console.warn('Could not format timestamp:', timestamp);
      return 'Invalid Date';
    }
  };

  // Render functions
  const renderSortIcon = (columnKey) => {
    if (sortConfig.key !== columnKey) {
      return <ArrowUpIcon className="w-4 h-4 text-gray-400" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUpIcon className="w-4 h-4 text-blue-600" />
      : <ArrowDownIcon className="w-4 h-4 text-blue-600" />;
  };

  const renderStatusBadge = (isActive) => {
    return (
      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
        isActive 
          ? 'bg-green-100 text-green-800' 
          : 'bg-red-100 text-red-800'
      }`}>
        {isActive ? 'Active' : 'Inactive'}
      </span>
    );
  };

  const renderImportModal = () => (
    <Modal 
      isOpen={showImportModal} 
      onClose={() => setShowImportModal(false)}
      title="Import Clients from CSV"
      size="lg"
    >
      <div className="space-y-6">
        {!csvFile ? (
          <div
            {...getRootProps()}
            className={`
              border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors
              ${isDragActive 
                ? 'border-blue-500 bg-blue-50' 
                : 'border-gray-300 hover:border-gray-400'
              }
            `}
          >
            <input {...getInputProps()} />
            <CloudArrowUpIcon className="w-12 h-12 mx-auto text-gray-400 mb-4" />
            <p className="text-lg font-medium text-gray-900 mb-2">
              {isDragActive ? 'Drop CSV file here' : 'Upload CSV file'}
            </p>
            <p className="text-sm text-gray-500">
              Drag and drop your CSV file here, or click to select
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="flex items-center">
                <CheckCircleIcon className="w-5 h-5 text-green-500 mr-2" />
                <span className="text-sm font-medium text-green-800">
                  File uploaded: {csvFile.name}
                </span>
              </div>
            </div>

            {csvValidation && (
              <div className="space-y-3">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h4 className="font-medium text-blue-900 mb-2">Validation Results</h4>
                  <div className="text-sm text-blue-800">
                    <p>Valid records: {csvValidation.validData.length}</p>
                    <p>Invalid records: {csvValidation.errors.length}</p>
                  </div>
                </div>

                {csvValidation.errors.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <h4 className="font-medium text-red-900 mb-2">Errors</h4>
                    <div className="max-h-32 overflow-y-auto">
                      {csvValidation.errors.slice(0, 5).map((error, index) => (
                        <div key={index} className="text-sm text-red-800 mb-1">
                          Row {error.row}: {error.errors.join(', ')}
                        </div>
                      ))}
                      {csvValidation.errors.length > 5 && (
                        <div className="text-sm text-red-600">
                          ... and {csvValidation.errors.length - 5} more errors
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {csvValidation.validData.length > 0 && (
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                    <h4 className="font-medium text-gray-900 mb-2">Preview (first 3 records)</h4>
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="border-b">
                            <th className="text-left py-2">Name</th>
                            <th className="text-left py-2">Email</th>
                            <th className="text-left py-2">Phone</th>
                            <th className="text-left py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {csvValidation.validData.slice(0, 3).map((row, index) => (
                            <tr key={index} className="border-b">
                              <td className="py-2">{row.name}</td>
                              <td className="py-2">{row.email}</td>
                              <td className="py-2">{row.phone || 'N/A'}</td>
                              <td className="py-2">{row.isActive ? 'Active' : 'Inactive'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {importProgress && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-blue-900">Importing...</span>
                  <span className="text-sm text-blue-800">{importProgress.percentage}%</span>
                </div>
                <div className="w-full bg-blue-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${importProgress.percentage}%` }}
                  />
                </div>
                <p className="text-sm text-blue-800 mt-1">
                  {importProgress.processed} of {importProgress.total} records processed
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end space-x-3 mt-6">
        <Button 
          variant="outline" 
          onClick={() => setShowImportModal(false)}
          disabled={importProgress}
        >
          Cancel
        </Button>
        {csvFile && (
          <Button 
            onClick={() => setCsvFile(null)}
            variant="outline"
            disabled={importProgress}
          >
            Upload Different File
          </Button>
        )}
        {csvValidation?.validData?.length > 0 && (
          <Button 
            onClick={() => handleImportClients('skip')}
            disabled={importProgress}
            className="bg-blue-600 hover:bg-blue-700"
          >
            Import Clients
          </Button>
        )}
      </div>
    </Modal>
  );

  const renderExportModal = () => (
    <Modal 
      isOpen={showExportModal} 
      onClose={() => setShowExportModal(false)}
      title="Export Clients to CSV"
    >
      <div className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Fields to Export
          </label>
          <div className="grid grid-cols-2 gap-3">
            {[
              { key: 'name', label: 'Name' },
              { key: 'email', label: 'Email' },
              { key: 'phone', label: 'Phone' },
              { key: 'dateOfBirth', label: 'Date of Birth' },
              { key: 'goals', label: 'Goals' },
              { key: 'medicalConditions', label: 'Medical Conditions' },
              { key: 'emergencyContact', label: 'Emergency Contact' },
              { key: 'isActive', label: 'Status' },
              { key: 'createdAt', label: 'Created Date' }
            ].map(field => (
              <label key={field.key} className="flex items-center">
                <input
                  type="checkbox"
                  checked={exportOptions.selectedFields.includes(field.key)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setExportOptions(prev => ({
                        ...prev,
                        selectedFields: [...prev.selectedFields, field.key]
                      }));
                    } else {
                      setExportOptions(prev => ({
                        ...prev,
                        selectedFields: prev.selectedFields.filter(f => f !== field.key)
                      }));
                    }
                  }}
                  className="mr-2"
                />
                <span className="text-sm text-gray-700">{field.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Filename
          </label>
          <Input
            value={exportOptions.filename}
            onChange={(e) => setExportOptions(prev => ({ ...prev, filename: e.target.value }))}
            placeholder={`clients_export_${new Date().toISOString().split('T')[0]}.csv`}
          />
        </div>

        <div className="flex items-center space-x-4">
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={exportOptions.includeHeaders}
              onChange={(e) => setExportOptions(prev => ({ ...prev, includeHeaders: e.target.checked }))}
              className="mr-2"
            />
            <span className="text-sm text-gray-700">Include headers</span>
          </label>
        </div>
      </div>

      <div className="flex justify-end space-x-3 mt-6">
        <Button variant="outline" onClick={() => setShowExportModal(false)}>
          Cancel
        </Button>
        <Button 
          onClick={handleExportClients}
          className="bg-green-600 hover:bg-green-700"
        >
          Export CSV
        </Button>
      </div>
    </Modal>
  );

  const renderInviteModal = () => (
    <InviteClientModal
      isOpen={isInviteModalOpen}
      onClose={() => {
        setIsInviteModalOpen(false);
        setInviteModalInitialData(null); // Clear initial data when closing
      }}
      onInvitationSent={handleInvitationSent}
      initialData={inviteModalInitialData}
    />
  );

  // Debug logging
  console.log('TrainerClients render:', {
    authLoading,
    user: !!user,
    userProfile: !!userProfile,
    userProfileName: userProfile?.name,
    loading,
    clientsCount: clients.length,
    isInviteModalOpen
  });

  // Show loading state while waiting for user authentication - use defensive approach
  if (authLoading || !user || !userProfile) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <p className="text-gray-600 mt-4">Loading user data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 px-4 sm:px-6 lg:px-8 py-6">
      {/* Mobile-friendly Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Client Management</h2>
          <p className="text-gray-600 mt-1">Manage your client roster and track their progress</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button 
            variant="outline" 
            onClick={() => setShowImportModal(true)}
            className="flex items-center w-full sm:w-auto justify-center"
          >
            <DocumentArrowUpIcon className="w-4 h-4 mr-2" />
            Import CSV
          </Button>
          <Button 
            variant="outline" 
            onClick={() => setShowExportModal(true)}
            className="flex items-center w-full sm:w-auto justify-center"
          >
            <DocumentArrowDownIcon className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
          <Button 
            onClick={() => {
              console.log('Invite Client button clicked, opening modal...');
              setInviteModalInitialData(null); // Clear any previous data
              setIsInviteModalOpen(true);
            }}
            className="flex items-center w-full sm:w-auto justify-center"
          >
            <UserPlusIcon className="w-4 h-4 mr-2" />
            Invite Client
          </Button>
          <Button 
            onClick={() => setShowAddModal(true)}
            className="flex items-center w-full sm:w-auto justify-center"
          >
            <UserPlusIcon className="w-4 h-4 mr-2" />
            Add Client
          </Button>
        </div>
      </div>

      {/* Mobile-friendly Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search clients..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          </div>
          <div className="flex items-center">
            <AdjustmentsHorizontalIcon className="w-4 h-4 text-gray-400 mr-2" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>
      </div>

      {/* Mobile-friendly Clients List */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        {/* Desktop Table - Hidden on Mobile */}
        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left">
                  <input
                    type="checkbox"
                    checked={selectedClients.length === clients.length && clients.length > 0}
                    onChange={handleSelectAll}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th 
                  className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('name')}
                >
                  <div className="flex items-center space-x-1">
                    <span>Name</span>
                    {renderSortIcon('name')}
                  </div>
                </th>
                <th 
                  className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('email')}
                >
                  <div className="flex items-center space-x-1">
                    <span>Email</span>
                    {renderSortIcon('email')}
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Phone
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th 
                  className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('createdAt')}
                >
                  <div className="flex items-center space-x-1">
                    <span>Joined</span>
                    {renderSortIcon('createdAt')}
                  </div>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {clients.map((client) => (
                <tr key={client.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={selectedClients.includes(client.id)}
                      onChange={() => handleClientSelection(client.id)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 h-10 w-10">
                        <div className="h-10 w-10 rounded-full bg-gradient-to-r from-blue-500 to-purple-500 flex items-center justify-center">
                          <span className="text-white font-medium text-sm">
                            {client.name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'N/A'}
                          </span>
                        </div>
                      </div>
                      <div className="ml-4">
                        <div className="text-sm font-medium text-gray-900">{client.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {client.email}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {client.phone || 'N/A'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {renderStatusBadge(client.isActive)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {client.createdAt ? new Date(client.createdAt.seconds * 1000).toLocaleDateString() : 'N/A'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <div className="flex space-x-2">
                      <button
                        onClick={() => openViewModal(client)}
                        className="text-blue-600 hover:text-blue-800"
                      >
                        <EyeIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openEditModal(client)}
                        className="text-green-600 hover:text-green-800"
                      >
                        <PencilIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openDeleteModal(client)}
                        className="text-red-600 hover:text-red-800"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards - Shown only on Mobile */}
        <div className="md:hidden">
          {clients.map((client) => (
            <div key={client.id} className="border-b border-gray-200 p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    checked={selectedClients.includes(client.id)}
                    onChange={() => handleClientSelection(client.id)}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 mr-3"
                  />
                  <div className="flex-shrink-0 h-10 w-10 mr-3">
                    <div className="h-10 w-10 rounded-full bg-gradient-to-r from-blue-500 to-purple-500 flex items-center justify-center">
                      <span className="text-white font-medium text-sm">
                        {client.name?.split(' ').map(n => n[0]).join('').toUpperCase() || 'N/A'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="font-medium text-gray-900">{client.name}</div>
                    <div className="text-sm text-gray-500">{client.email}</div>
                  </div>
                </div>
                {renderStatusBadge(client.isActive)}
              </div>
              <div className="flex items-center justify-between text-sm">
                <div className="text-gray-500">
                  {client.phone || 'No phone'}
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => openViewModal(client)}
                    className="p-2 text-blue-600 hover:text-blue-800 rounded-full hover:bg-blue-50"
                  >
                    <EyeIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openEditModal(client)}
                    className="p-2 text-green-600 hover:text-green-800 rounded-full hover:bg-green-50"
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => openDeleteModal(client)}
                    className="p-2 text-red-600 hover:text-red-800 rounded-full hover:bg-red-50"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {clients.length === 0 && (
          <div className="text-center py-12">
            <UserPlusIcon className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No clients found</h3>
            <p className="text-gray-500 mb-4">
              {searchTerm ? 'No clients match your search criteria.' : 'Get started by adding your first client.'}
            </p>
            <Button onClick={() => setShowAddModal(true)}>
              <UserPlusIcon className="w-4 h-4 mr-2" />
              Add Client
            </Button>
          </div>
        )}

        {/* Pagination */}
        {hasMore && (
          <div className="px-4 sm:px-6 py-3 border-t border-gray-200">
            <Button
              variant="outline"
              onClick={() => loadClients(currentPage + 1, true)}
              disabled={loading}
              className="w-full"
            >
              {loading ? <LoadingSpinner size="sm" /> : 'Load More'}
            </Button>
          </div>
        )}
      </div>

      {/* Add Client Modal */}
      <Modal 
        isOpen={showAddModal} 
        onClose={() => setShowAddModal(false)}
        title="Add New Client"
      >
        <form onSubmit={handleAddClient} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
            <Input
              required
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Enter client name"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
            <Input
              type="email"
              required
              value={formData.email}
              onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
              placeholder="Enter email address"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <Input
              type="tel"
              value={formData.phone}
              onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
              placeholder="Enter phone number"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
            <Input
              type="date"
              value={formData.dateOfBirth}
              onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
            />
          </div>

          <div className="flex justify-end space-x-3 mt-6">
            <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>
              Cancel
            </Button>
            <Button type="submit">
              Add Client
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Client Modal */}
      <Modal 
        isOpen={showEditModal} 
        onClose={() => setShowEditModal(false)}
        title="Edit Client"
      >
        <form onSubmit={handleEditClient} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
            <Input
              required
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Enter client name"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
            <Input
              type="email"
              required
              value={formData.email}
              onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
              placeholder="Enter email address"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <Input
              type="tel"
              value={formData.phone}
              onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
              placeholder="Enter phone number"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
            <Input
              type="date"
              value={formData.dateOfBirth}
              onChange={(e) => setFormData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
            />
          </div>

          <div className="flex justify-end space-x-3 mt-6">
            <Button type="button" variant="outline" onClick={() => setShowEditModal(false)}>
              Cancel
            </Button>
            <Button type="submit">
              Update Client
            </Button>
          </div>
        </form>
      </Modal>

      {/* View Client Modal */}
      <Modal 
        isOpen={showViewModal} 
        onClose={() => setShowViewModal(false)}
        title="Client Details"
      >
        {selectedClient && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Name</label>
                <p className="text-gray-900">{selectedClient.name}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Email</label>
                <p className="text-gray-900">{selectedClient.email}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Phone</label>
                <p className="text-gray-900">{selectedClient.phone || 'N/A'}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Date of Birth</label>
                <p className="text-gray-900">{selectedClient.dateOfBirth || 'N/A'}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Status</label>
                <div className="mt-1">{renderStatusBadge(selectedClient.isActive)}</div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Joined</label>
                <p className="text-gray-900">
                  {selectedClient.createdAt ? new Date(selectedClient.createdAt.seconds * 1000).toLocaleDateString() : 'N/A'}
                </p>
              </div>
            </div>
            
            {selectedClient.goals && selectedClient.goals.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700">Goals</label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {selectedClient.goals.map((goal, index) => (
                    <span key={index} className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">
                      {goal}
                    </span>
                  ))}
                </div>
              </div>
            )}
            
            {selectedClient.medicalConditions && selectedClient.medicalConditions.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700">Medical Conditions</label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {selectedClient.medicalConditions.map((condition, index) => (
                    <span key={index} className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded-full">
                      {condition}
                    </span>
                  ))}
                </div>
              </div>
            )}
            
            {selectedClient.emergencyContact && selectedClient.emergencyContact.name && (
              <div>
                <label className="block text-sm font-medium text-gray-700">Emergency Contact</label>
                <div className="mt-1 text-gray-900">
                  <p>{selectedClient.emergencyContact.name}</p>
                  <p className="text-sm text-gray-600">{selectedClient.emergencyContact.phone}</p>
                  <p className="text-sm text-gray-600">{selectedClient.emergencyContact.relationship}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal 
        isOpen={showDeleteModal} 
        onClose={() => setShowDeleteModal(false)}
        title="Delete Client"
      >
        {selectedClient && (
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              <ExclamationCircleIcon className="w-12 h-12 text-red-500" />
              <div>
                <h3 className="text-lg font-medium text-gray-900">Are you sure?</h3>
                <p className="text-gray-600">
                  This will permanently delete <strong>{selectedClient.name}</strong> and all associated data. 
                  This action cannot be undone.
                </p>
              </div>
            </div>
            
            <div className="flex justify-end space-x-3">
              <Button variant="outline" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDeleteClient}>
                Delete Client
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Import Modal */}
      {renderImportModal()}

      {/* Export Modal */}
      {renderExportModal()}

      {/* Invite Client Modal */}
      {renderInviteModal()}

      {/* Pending Invitations Section */}
      {invitations.length > 0 && (
        <div className="mt-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Pending Invitations</h3>
          {/* Desktop Table - Hidden on Mobile */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Phone</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Sent</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {invitations
                  .filter(inv => inv.status === 'pending')
                  .map(invitation => (
                    <tr key={invitation.id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{invitation.email}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{invitation.clientName || '-'}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {invitation.phoneNumber ? (
                          <div className="flex items-center space-x-2">
                            <span>{invitation.phoneNumber}</span>
                            <button
                              onClick={() => {
                                const smsUrl = `sms:${invitation.phoneNumber}`;
                                window.location.href = smsUrl;
                              }}
                              className="text-blue-600 hover:text-blue-800"
                              title="Open in messaging app"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                              </svg>
                            </button>
                          </div>
                        ) : '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{formatTimestamp(invitation.createdAt)}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800">
                          Pending
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleResendInvitation(invitation.id)}
                        >
                          Resend
                        </Button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards - Shown only on Mobile */}
          <div className="md:hidden divide-y divide-gray-200">
            {invitations
              .filter(inv => inv.status === 'pending')
              .map(invitation => (
                <div key={invitation.id} className="p-4">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <div className="font-medium text-gray-900">{invitation.email}</div>
                      <div className="text-sm text-gray-500">{invitation.clientName || '-'}</div>
                      {invitation.phoneNumber && (
                        <div className="flex items-center space-x-2 mt-1">
                          <span className="text-sm text-gray-600">{invitation.phoneNumber}</span>
                          <button
                            onClick={() => {
                              const smsUrl = `sms:${invitation.phoneNumber}`;
                              window.location.href = smsUrl;
                            }}
                            className="text-blue-600 hover:text-blue-800"
                            title="Open in messaging app"
                          >
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                            </svg>
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800">
                      Pending
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <div className="text-sm text-gray-500">
                      Sent: {formatTimestamp(invitation.createdAt)}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleResendInvitation(invitation.id)}
                    >
                      Resend
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default TrainerClients; 