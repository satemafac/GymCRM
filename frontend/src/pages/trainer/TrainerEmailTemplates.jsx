import React from 'react';
import EmailTemplateManager from '../../components/trainer/EmailTemplateManager';

const TrainerEmailTemplates = () => {
  return (
    <div className="flex-1 min-h-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <EmailTemplateManager />
      </div>
    </div>
  );
};

export default TrainerEmailTemplates;