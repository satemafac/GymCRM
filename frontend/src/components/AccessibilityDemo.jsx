import React, { useState, useRef } from 'react';
import { Button } from './ui/Button';
import { Input, Textarea, Select } from './ui/Input';
import { Card, CardHeader, CardBody, CardFooter } from './ui/Card';
import { Modal, ConfirmationModal } from './ui/Modal';
import { Table, SimpleTable } from './ui/Table';
import { cn } from '../design-system/utils';

const AccessibilityDemo = () => {
  const [selectedTab, setSelectedTab] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: ''
  });

  const announceRef = useRef();

  const announce = (message) => {
    if (announceRef.current) {
      announceRef.current.textContent = message;
      setTimeout(() => {
        announceRef.current.textContent = '';
      }, 1000);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    announce('Form submitted successfully');
    setFormData({ name: '', email: '', phone: '', message: '' });
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const sampleData = [
    { id: 1, name: 'John Doe', email: 'john@example.com', role: 'Admin' },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com', role: 'User' },
    { id: 3, name: 'Bob Johnson', email: 'bob@example.com', role: 'Editor' }
  ];

  const tableHeaders = ['Name', 'Email', 'Role', 'Actions'];

  const renderTableRow = (row) => (
    <>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{row.name}</td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{row.email}</td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">{row.role}</td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
        <Button 
          variant="secondary" 
          size="sm"
          onClick={() => announce(`Editing ${row.name}`)}
          aria-label={`Edit ${row.name}`}
        >
          Edit
        </Button>
      </td>
    </>
  );

  const tabs = [
    { id: 'forms', label: 'Accessible Forms', content: 'forms' },
    { id: 'navigation', label: 'Keyboard Navigation', content: 'navigation' },
    { id: 'announcements', label: 'Screen Reader', content: 'announcements' },
    { id: 'testing', label: 'Accessibility Testing', content: 'testing' }
  ];

  return (
    <div className="space-y-8">
      {/* Live Region for Announcements */}
      <div
        ref={announceRef}
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        role="status"
      />

      {/* Header */}
      <div className="text-center">
        <h1 className="heading-2 mb-4">Accessibility Features Demo</h1>
        <p className="text-gray-600 max-w-2xl mx-auto">
          This demo showcases WCAG 2.1 AA compliant components with proper keyboard navigation,
          screen reader support, and accessibility testing tools.
        </p>
      </div>

      {/* Tab Navigation */}
      <div className="card">
        <div className="card-header">
          <nav role="tablist" aria-label="Accessibility demo sections">
            <div className="flex space-x-1 bg-gray-100 p-1 rounded-lg">
              {tabs.map((tab, index) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={selectedTab === index}
                  aria-controls={`tabpanel-${tab.id}`}
                  id={`tab-${tab.id}`}
                  className={cn(
                    'px-4 py-2 text-sm font-medium rounded-md transition-colors',
                    'focus:outline-none focus:ring-2 focus:ring-primary-500',
                    selectedTab === index
                      ? 'bg-white text-primary-600 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                  )}
                  onClick={() => {
                    setSelectedTab(index);
                    announce(`Switched to ${tab.label} tab`);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </nav>
        </div>

        <div className="card-body">
          {/* Forms Tab */}
          {selectedTab === 0 && (
            <div
              role="tabpanel"
              id="tabpanel-forms"
              aria-labelledby="tab-forms"
              className="space-y-6"
            >
              <div>
                <h3 className="heading-4 mb-4">Accessible Form Example</h3>
                <form onSubmit={handleFormSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      label="Full Name"
                      id="name"
                      value={formData.name}
                      onChange={(e) => handleInputChange('name', e.target.value)}
                      required
                      description="Enter your full name"
                    />
                    <Input
                      label="Email Address"
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => handleInputChange('email', e.target.value)}
                      required
                      description="We'll never share your email"
                    />
                  </div>
                  
                  <Input
                    label="Phone Number"
                    id="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => handleInputChange('phone', e.target.value)}
                    description="Optional: Include country code if international"
                  />
                  
                  <Textarea
                    label="Message"
                    id="message"
                    value={formData.message}
                    onChange={(e) => handleInputChange('message', e.target.value)}
                    rows={4}
                    description="Share your thoughts or questions"
                  />
                  
                  <Select
                    label="Priority Level"
                    id="priority"
                    required
                    placeholder="Select priority..."
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </Select>
                  
                  <div className="pt-4">
                    <Button type="submit" className="mr-4">
                      Submit Form
                    </Button>
                    <Button
                      variant="secondary"
                      type="button"
                      onClick={() => {
                        setFormData({ name: '', email: '', phone: '', message: '' });
                        announce('Form cleared');
                      }}
                    >
                      Clear Form
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Navigation Tab */}
          {selectedTab === 1 && (
            <div
              role="tabpanel"
              id="tabpanel-navigation"
              aria-labelledby="tab-navigation"
              className="space-y-6"
            >
              <div>
                <h3 className="heading-4 mb-4">Keyboard Navigation</h3>
                <div className="space-y-4">
                  <div className="p-4 bg-blue-50 rounded-lg">
                    <h4 className="font-medium text-blue-900 mb-2">Navigation Instructions:</h4>
                    <ul className="text-sm text-blue-800 space-y-1">
                      <li>• Use <kbd className="px-2 py-1 bg-blue-200 rounded">Tab</kbd> to move forward through interactive elements</li>
                      <li>• Use <kbd className="px-2 py-1 bg-blue-200 rounded">Shift + Tab</kbd> to move backward</li>
                      <li>• Use <kbd className="px-2 py-1 bg-blue-200 rounded">Enter</kbd> or <kbd className="px-2 py-1 bg-blue-200 rounded">Space</kbd> to activate buttons</li>
                      <li>• Use <kbd className="px-2 py-1 bg-blue-200 rounded">Arrow Keys</kbd> to navigate within button groups</li>
                    </ul>
                  </div>
                  
                  <div className="space-y-3">
                    <h4 className="font-medium">Try keyboard navigation with these buttons:</h4>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => announce('Button 1 activated')}>Button 1</Button>
                      <Button variant="secondary" onClick={() => announce('Button 2 activated')}>Button 2</Button>
                      <Button variant="success" onClick={() => announce('Button 3 activated')}>Button 3</Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Screen Reader Tab */}
          {selectedTab === 2 && (
            <div
              role="tabpanel"
              id="tabpanel-announcements"
              aria-labelledby="tab-announcements"
              className="space-y-6"
            >
              <div>
                <h3 className="heading-4 mb-4">Screen Reader Features</h3>
                <div className="space-y-4">
                  <div className="p-4 bg-green-50 rounded-lg">
                    <h4 className="font-medium text-green-900 mb-2">Screen Reader Support:</h4>
                    <ul className="text-sm text-green-800 space-y-1">
                      <li>• All interactive elements have proper ARIA labels</li>
                      <li>• Form fields include descriptions and error messages</li>
                      <li>• Live regions announce dynamic content changes</li>
                      <li>• Semantic HTML structure for better navigation</li>
                    </ul>
                  </div>
                  
                  <div className="space-y-3">
                    <h4 className="font-medium">Test Live Announcements:</h4>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => announce('This is a polite announcement')}>
                        Polite Announcement
                      </Button>
                      <Button 
                        variant="warning" 
                        onClick={() => announce('This is an important alert')}
                      >
                        Alert Announcement
                      </Button>
                    </div>
                  </div>
                  
                  <div>
                    <h4 className="font-medium mb-2">Data Table Example:</h4>
                    <SimpleTable
                      headers={tableHeaders}
                      data={sampleData}
                      renderRow={renderTableRow}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Testing Tab */}
          {selectedTab === 3 && (
            <div
              role="tabpanel"
              id="tabpanel-testing"
              aria-labelledby="tab-testing"
              className="space-y-6"
            >
              <div>
                <h3 className="heading-4 mb-4">Accessibility Testing</h3>
                <div className="space-y-4">
                  <div className="p-4 bg-purple-50 rounded-lg">
                    <h4 className="font-medium text-purple-900 mb-2">Testing Tools:</h4>
                    <ul className="text-sm text-purple-800 space-y-1">
                      <li>• Built-in axe-core accessibility testing</li>
                      <li>• Color contrast ratio validation</li>
                      <li>• Keyboard navigation testing</li>
                      <li>• Screen reader compatibility checks</li>
                    </ul>
                  </div>
                  
                  <div className="space-y-3">
                    <h4 className="font-medium">Test Modal Dialogs:</h4>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => setShowModal(true)}>
                        Open Modal
                      </Button>
                      <Button 
                        variant="warning" 
                        onClick={() => setShowConfirmModal(true)}
                      >
                        Open Confirmation
                      </Button>
                    </div>
                  </div>
                  
                  <div className="p-4 bg-gray-50 rounded-lg">
                    <h4 className="font-medium mb-2">Accessibility Checklist:</h4>
                    <ul className="text-sm space-y-1">
                      <li>✅ Semantic HTML structure</li>
                      <li>✅ Proper heading hierarchy</li>
                      <li>✅ Keyboard navigation support</li>
                      <li>✅ Screen reader compatibility</li>
                      <li>✅ Color contrast compliance</li>
                      <li>✅ Focus management</li>
                      <li>✅ ARIA attributes</li>
                      <li>✅ Error handling and validation</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Test Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title="Accessible Modal Example"
      >
        <div className="space-y-4">
          <p>This modal demonstrates proper accessibility features:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Focus is trapped within the modal</li>
            <li>Escape key closes the modal</li>
            <li>Screen readers announce the modal</li>
            <li>Focus returns to trigger element on close</li>
          </ul>
          <div className="flex justify-end space-x-2">
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              Close
            </Button>
            <Button onClick={() => {
              setShowModal(false);
              announce('Modal action completed');
            }}>
              Confirm
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={() => {
          setShowConfirmModal(false);
          announce('Action confirmed');
        }}
        title="Confirm Action"
        message="Are you sure you want to perform this action? This cannot be undone."
        confirmText="Yes, Continue"
        cancelText="Cancel"
        variant="warning"
      />
    </div>
  );
};

export default AccessibilityDemo; 