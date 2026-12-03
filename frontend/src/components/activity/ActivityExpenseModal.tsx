'use client';

import React from 'react';
import WorkExpenseLinker, {
  ACTIVITY_TYPE_TO_PURPOSE_MAP,
  WorkExpenseContext,
} from '@/components/expenses/WorkExpenseLinker';

export { ACTIVITY_TYPE_TO_PURPOSE_MAP };

export type ActivityExpenseContext = WorkExpenseContext;

interface ActivityExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  context: ActivityExpenseContext;
  onSuccess?: () => void;
}

/**
 * Unified entry point delegating to the single shared WorkExpenseLinker engine
 * so Schedule Detail, Ticket Work, and Activities never duplicate expense logic.
 */
export default function ActivityExpenseModal({
  isOpen,
  onClose,
  context,
  onSuccess,
}: ActivityExpenseModalProps) {
  return (
    <WorkExpenseLinker
      isOpen={isOpen}
      onClose={onClose}
      context={context}
      onSuccess={() => {
        if (onSuccess) onSuccess();
      }}
    />
  );
}
