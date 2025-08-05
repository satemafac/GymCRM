import React, { useState, useEffect } from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { useNotification } from '../ui/NotificationSystem';
import { 
  getEmailTemplates, 
  createEmailTemplate, 
  updateEmailTemplate, 
  deleteEmailTemplate 
} from '../../services/emailTemplateService';

const EmailTemplateManager = () => {
  const [templates, setTemplates] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    type: 'client-invitation',
    subject: '',
    htmlContent: '',
    textContent: '',
    isActive: true
  });
  const notification = useNotification();

  console.log('EmailTemplateManager render - isModalOpen:', isModalOpen, 'isLoading:', isLoading);

  useEffect(() => {
    // Add timeout to prevent infinite loading if Firebase is down
    const timeoutId = setTimeout(() => {
      if (isLoading) {
        console.warn('Template loading timeout - setting to empty state');
        setTemplates([]);
        setIsLoading(false);
      }
    }, 10000); // 10 second timeout

    loadTemplates().catch((error) => {
      console.error('Failed to load templates:', error);
      // Ensure we don't stay in loading state
      setTemplates([]);
      setIsLoading(false);
    }).finally(() => {
      clearTimeout(timeoutId);
    });

    return () => clearTimeout(timeoutId);
  }, []);

  const loadTemplates = async () => {
    try {
      setIsLoading(true);
      const templateList = await getEmailTemplates();
      setTemplates(templateList);
    } catch (error) {
      console.error('Error loading templates:', error);
      // Set empty array to prevent infinite loading state
      setTemplates([]);
      // Only show notification error if we have the notification system
      try {
        notification?.error('Failed to load email templates. You can still create new templates.');
      } catch (notificationError) {
        console.warn('Notification system not available:', notificationError);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenModal = (template = null) => {
    console.log('handleOpenModal called with:', template);
    console.log('Setting up form data...');
    
    if (template) {
      setEditingTemplate(template);
      setFormData({
        name: template.name,
        type: template.type,
        subject: template.subject,
        htmlContent: template.htmlContent,
        textContent: template.textContent,
        isActive: template.isActive
      });
    } else {
      setEditingTemplate(null);
      setFormData({
        name: '',
        type: 'client-invitation',
        subject: '',
        htmlContent: '',
        textContent: '',
        isActive: true
      });
    }
    
    console.log('About to set modal open to true');
    setIsModalOpen(true);
    console.log('setIsModalOpen(true) called');
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingTemplate(null);
    setFormData({
      name: '',
      type: 'client-invitation',
      subject: '',
      htmlContent: '',
      textContent: '',
      isActive: true
    });
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    console.log('🚀 Form submission started');
    console.log('📝 Form data:', formData);
    console.log('✏️ Editing template:', editingTemplate);
    
    try {
      if (editingTemplate) {
        console.log('📝 Updating existing template...');
        await updateEmailTemplate(editingTemplate.id, formData);
        try {
          notification?.success('Template updated successfully');
        } catch (notifError) {
          console.log('Template updated successfully');
        }
      } else {
        console.log('➕ Creating new template...');
        const result = await createEmailTemplate(formData);
        console.log('✅ Create result:', result);
        try {
          notification?.success('Template created successfully');
        } catch (notifError) {
          console.log('Template created successfully');
        }
      }
      
      console.log('🔄 Refreshing templates list...');
      handleCloseModal();
      loadTemplates();
      console.log('✅ Template operation completed successfully');
    } catch (error) {
      console.error('❌ Error saving template:', error);
      console.error('❌ Error details:', error.message, error.code);
      try {
        notification?.error('Failed to save template: ' + error.message);
      } catch (notifError) {
        console.error('Failed to save template - notification system unavailable');
      }
    }
  };

  const handleDelete = async (templateId) => {
    if (!window.confirm('Are you sure you want to delete this template?')) {
      return;
    }

    try {
      await deleteEmailTemplate(templateId);
      try {
        notification?.success('Template deleted successfully');
      } catch (notifError) {
        console.log('Template deleted successfully');
      }
      loadTemplates();
    } catch (error) {
      console.error('Error deleting template:', error);
      try {
        notification?.error('Failed to delete template');
      } catch (notifError) {
        console.error('Failed to delete template - notification system unavailable');
      }
    }
  };

  const templateTypes = [
    { value: 'client-invitation', label: 'Client Invitation' },
    { value: 'welcome', label: 'Welcome Email' },
    { value: 'reminder', label: 'Appointment Reminder' },
    { value: 'custom', label: 'Custom' }
  ];

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="text-gray-600">Loading templates...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-gray-900">Email Templates</h2>
        <Button
          variant="primary"
          onClick={() => handleOpenModal()}
        >
          Create Template
        </Button>
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <p>No email templates found.</p>
          <p>Create your first template to get started.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {templates.map((template) => (
            <div
              key={template.id}
              className="bg-white border border-gray-200 rounded-lg p-4 sm:p-6 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start mb-4 space-y-2 sm:space-y-0">
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-semibold text-gray-900 truncate">
                    {template.name}
                  </h3>
                  <p className="text-sm text-gray-500 capitalize">
                    Type: {template.type.replace('-', ' ')}
                  </p>
                  <p className="text-sm text-gray-600 mt-1 line-clamp-2">
                    Subject: {template.subject}
                  </p>
                </div>
                <div className="flex items-center justify-end sm:justify-start space-x-2 flex-shrink-0">
                  <span
                    className={`px-2 py-1 text-xs font-medium rounded-full ${
                      template.isActive
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {template.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenModal(template)}
                >
                  Edit
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleDelete(template.id)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {console.log('About to render Modal with isOpen:', isModalOpen)}
      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={editingTemplate ? 'Edit Template' : 'Create Template'}
        size="large"
      >
        <form 
          onSubmit={(e) => {
            console.log('📋 FORM ONSUBMIT TRIGGERED!');
            handleSubmit(e);
          }} 
          className="space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Template Name"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              placeholder="e.g., Client Welcome Email"
              required
            />
            
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">
                Template Type
              </label>
              <select
                value={formData.type}
                onChange={(e) => handleInputChange('type', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                required
              >
                {templateTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label="Email Subject"
            value={formData.subject}
            onChange={(e) => handleInputChange('subject', e.target.value)}
            placeholder="Use {{variableName}} for dynamic content"
            required
          />

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              HTML Content
            </label>
            <textarea
              value={formData.htmlContent}
              onChange={(e) => handleInputChange('htmlContent', e.target.value)}
              placeholder="HTML email content. Use {{variableName}} for dynamic content."
              rows={8}
              className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y min-h-[120px]"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              Text Content (Fallback)
            </label>
            <textarea
              value={formData.textContent}
              onChange={(e) => handleInputChange('textContent', e.target.value)}
              placeholder="Plain text version of the email"
              rows={4}
              className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y min-h-[80px]"
              required
            />
          </div>

          <div className="flex items-center">
            <input
              type="checkbox"
              id="isActive"
              checked={formData.isActive}
              onChange={(e) => handleInputChange('isActive', e.target.checked)}
              className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
            />
            <label htmlFor="isActive" className="ml-2 text-sm text-gray-700">
              Template is active
            </label>
          </div>

          <div className="bg-gray-50 p-3 rounded-md">
            <h4 className="text-sm font-medium text-gray-700 mb-2">Available Variables:</h4>
            <div className="text-xs text-gray-600 grid grid-cols-2 gap-1">
              <p><code>{'{{clientName}}'}</code> - Client's name</p>
              <p><code>{'{{trainerName}}'}</code> - Trainer's name</p>
              <p><code>{'{{invitationLink}}'}</code> - Registration link</p>
              <p><code>{'{{expiryHours}}'}</code> - Hours until expiry</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 pt-4 border-t border-gray-200">
            <Button
              variant="ghost"
              type="button"
              onClick={handleCloseModal}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              onClick={(e) => {
                console.log('🔥 SUBMIT BUTTON CLICKED DIRECTLY!');
                handleSubmit(e);
              }}
            >
              {editingTemplate ? 'Update Template' : 'Create Template'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default EmailTemplateManager;