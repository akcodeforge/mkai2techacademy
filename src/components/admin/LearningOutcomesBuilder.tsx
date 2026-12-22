'use client';

import React from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, CheckCircle2 } from 'lucide-react';

interface LearningOutcomesBuilderProps {
  value: string[];
  onChange: (next: string[]) => void;
}

export default function LearningOutcomesBuilder({ value, onChange }: LearningOutcomesBuilderProps) {
  const items = Array.isArray(value) ? value : [];

  const addItem = () => onChange([...items, '']);
  const updateItem = (idx: number, text: string) => {
    const next = [...items];
    next[idx] = text;
    onChange(next);
  };
  const removeItem = (idx: number) => onChange(items.filter((_, i) => i !== idx));
  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  return (
    <div className="space-y-2 rounded-lg border border-[#0F1E36]/15 p-3 bg-[#FAF7F0]/60">
      <div className="flex items-center justify-between">
        <label className="font-semibold text-[#0F1E36]">Curriculum Highlights / Learning Outcomes</label>
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 rounded-md bg-[#0F1E36] text-[#FAF7F0] px-2.5 py-1 text-[11px] font-semibold"
        >
          <Plus className="w-3 h-3" /> Add Highlight
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-[11px] text-[#0F1E36]/55">No highlights added yet.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <input
                value={item}
                placeholder={`Highlight #${idx + 1}`}
                onChange={(e) => updateItem(idx, e.target.value)}
                className="flex-1 rounded-md border bg-white px-2.5 py-1.5 text-xs"
              />
              <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx === 0} className="p-1 rounded border bg-white disabled:opacity-30" title="Move up">
                <ArrowUp className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx === items.length - 1} className="p-1 rounded border bg-white disabled:opacity-30" title="Move down">
                <ArrowDown className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => removeItem(idx)} className="p-1 rounded border bg-white text-[#8A273D]" title="Remove">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
