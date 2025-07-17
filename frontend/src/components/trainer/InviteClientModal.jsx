import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useNotification } from '../ui/NotificationSystem';
import { createInvitation } from '../../services/invitationService';
import { isValidEmail } from '../../utils/validation';

const InviteClientModal = ({ isOpen, onClose, onInvitationSent }) => {
  const [email, setEmail] = useState('');
  const [clientName, setClientName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const notification = useNotification();

  const resetForm = () => {
    setEmail('');
    setClientName('');
    setEmailError('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const validateForm = () => {
    let isValid = true;
    
    if (!email) {
      setEmailError('Email is required');
      isValid = false;
    } else if (!isValidEmail(email)) {
      setEmailError('Please enter a valid email address');
      isValid = false;
    } else {
      setEmailError('');
    }

    return isValid;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsLoading(true);
    try {
      const invitation = await createInvitation(email, clientName);
      
      notification.success(`Invitation sent to ${email}`);

      if (onInvitationSent) {
        onInvitationSent(invitation);
      }
      
      handleClose();
    } catch (error) {
      console.error('Error sending invitation:', error);
      
      notification.error(error.message || 'Failed to send invitation');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Invite New Client">
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-4">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="client@example.com"
            label="Email Address"
            required
            error={emailError}
          />

          <Input
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Enter client's name"
            label="Client Name (Optional)"
          />
        </div>

        <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
          <Button
            variant="ghost"
            onClick={handleClose}
            type="button"
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            loading={isLoading}
            loadingText="Sending..."
          >
            Send Invitation
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default InviteClientModal; 