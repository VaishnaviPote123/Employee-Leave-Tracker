export const SHIFT_TYPES = [
  { key: 'MOR', label: 'Morning Shift' },
  { key: 'AFT', label: 'Afternoon Shift' },
  { key: 'NGT', label: 'Night Shift' }
];

export const shiftTypeKey = shift => {
  const value = `${shift?.code || ''} ${shift?.name || ''}`.toLowerCase();
  if (value.includes('morning') || /\bmor\b/.test(value)) return 'MOR';
  if (value.includes('afternoon') || /\baft\b/.test(value)) return 'AFT';
  if (value.includes('night') || /\bngt\b/.test(value)) return 'NGT';
  return null;
};

export const shiftTypeLabel = shift => SHIFT_TYPES.find(type => type.key === shiftTypeKey(shift))?.label || shift?.name || 'Shift';

export const getShiftTypeOptions = (assignments, currentShift) => {
  const currentType = shiftTypeKey(currentShift);
  const availableTypes = new Set((assignments || []).map(assignment => shiftTypeKey(assignment.shift)).filter(Boolean));
  return SHIFT_TYPES.map(type => ({
    ...type,
    disabled: type.key === currentType || !availableTypes.has(type.key)
  }));
};
