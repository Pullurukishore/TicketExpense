'use client';

import React from 'react';
import { Receipt, CheckCircle2, Clock } from 'lucide-react';

export type InlineExpenseChoice = 'NO_EXPENSE' | 'ADD_NOW' | 'REMIND_LATER';

interface InlineExpenseChoiceBarProps {
  value: InlineExpenseChoice;
  onChange: (choice: InlineExpenseChoice) => void;
  linkedCount?: number;
}

export function InlineExpenseChoiceBar({
  value,
  onChange,
  linkedCount = 0,
}: InlineExpenseChoiceBarProps) {
  return (
    <div className="p-3.5 rounded-xl border border-[#96AEC2]/50 bg-[#96AEC2]/10 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#546A7A] flex items-center gap-1.5">
          <Receipt className="h-4 w-4 text-[#6F8A9D]" />
          Any expense during this work?
        </span>
        {linkedCount > 0 && (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
            {linkedCount} already linked
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onChange('NO_EXPENSE')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all min-h-[42px] ${
            value === 'NO_EXPENSE'
              ? 'bg-[#4F6A64] text-white border-[#4F6A64] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>No Expense</span>
        </button>

        <button
          type="button"
          onClick={() => onChange('ADD_NOW')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all min-h-[42px] ${
            value === 'ADD_NOW'
              ? 'bg-[#6F8A9D] text-white border-[#6F8A9D] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <Receipt className="h-3.5 w-3.5 shrink-0" />
          <span>Add / Link Expense</span>
        </button>

        <button
          type="button"
          onClick={() => onChange('REMIND_LATER')}
          className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all min-h-[42px] ${
            value === 'REMIND_LATER'
              ? 'bg-[#CE9F6B] text-white border-[#CE9F6B] shadow-sm'
              : 'bg-white text-[#546A7A] border-[#AEBFC3] hover:bg-gray-50'
          }`}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Bill Pending (Today)</span>
        </button>
      </div>
    </div>
  );
}
