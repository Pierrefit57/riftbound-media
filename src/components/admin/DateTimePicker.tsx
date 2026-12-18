import React, { useState, useRef, useEffect, useMemo } from 'react';
import { DayPicker } from 'react-day-picker';
import { format, isValid, parseISO, startOfDay } from 'date-fns';
import { fr } from 'date-fns/locale';
import 'react-day-picker/dist/style.css';

export interface DateTimePickerProps {
    id?: string;
    name?: string;
    label?: string;
    initialDate?: string | Date | null; // ISO string, YYYY-MM-DD, or Date object (uncontrolled)
    value?: Date | undefined; // Controlled value (when passed, overrides internal date state)
    required?: boolean;
    hideTime?: boolean;
    clearable?: boolean;
    minDate?: Date;
    defaultMonth?: Date;
    placeholder?: string;
    onChange?: (date: Date | undefined) => void;
}

function parseDateValue(input?: string | Date | null): Date | undefined {
    if (!input) return undefined;
    if (input instanceof Date) return isValid(input) ? new Date(input.getTime()) : undefined;
    const parsed = parseISO(input);
    return isValid(parsed) ? parsed : undefined;
}

export default function DateTimePicker({
    id,
    name,
    label,
    initialDate,
    value,
    required = false,
    hideTime = false,
    clearable = false,
    minDate,
    defaultMonth,
    placeholder,
    onChange,
}: DateTimePickerProps) {
    const isControlled = value !== undefined || onChange !== undefined && initialDate === undefined;

    const [internalDate, setInternalDate] = useState<Date | undefined>(() =>
        parseDateValue(initialDate)
    );
    const selectedDate = isControlled ? value : internalDate;

    const [isOpen, setIsOpen] = useState(false);
    const [displayMonth, setDisplayMonth] = useState<Date>(() => {
        return selectedDate || defaultMonth || new Date();
    });
    const [timeValue, setTimeValue] = useState(() =>
        selectedDate ? format(selectedDate, 'HH:mm') : '00:00'
    );

    const containerRef = useRef<HTMLDivElement>(null);

    const currentYear = new Date().getFullYear();
    const startMonth = useMemo(() => new Date(currentYear - 3, 0, 1), [currentYear]);
    const endMonth = useMemo(() => new Date(currentYear + 6, 11, 1), [currentYear]);

    // Sync timeValue & displayMonth when controlled value changes
    useEffect(() => {
        if (!isControlled) return;
        if (value && isValid(value)) {
            setTimeValue(format(value, 'HH:mm'));
            setDisplayMonth(value);
        } else if (defaultMonth && isValid(defaultMonth)) {
            setDisplayMonth(defaultMonth);
        }
    }, [isControlled, value, defaultMonth]);

    // Close on outside click or Escape
    useEffect(() => {
        if (!isOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    // Listen for external updates (e.g., draft restoration in articles admin)
    useEffect(() => {
        if (!id || isControlled) return;
        const handleExternalUpdate = (e: CustomEvent) => {
            if (e.detail && 'date' in e.detail) {
                if (!e.detail.date) {
                    setInternalDate(undefined);
                    return;
                }
                const newDate = parseDateValue(e.detail.date);
                if (newDate) {
                    setInternalDate(newDate);
                    setTimeValue(format(newDate, 'HH:mm'));
                    setDisplayMonth(newDate);
                }
            }
        };

        window.addEventListener(`update-date-${id}`, handleExternalUpdate as EventListener);
        return () =>
            window.removeEventListener(`update-date-${id}`, handleExternalUpdate as EventListener);
    }, [id, isControlled]);

    const hiddenDateValue =
        selectedDate && isValid(selectedDate) ? selectedDate.toISOString() : '';

    const commitDate = (newDate: Date | undefined) => {
        if (!isControlled) {
            setInternalDate(newDate);
        }
        if (id) {
            window.dispatchEvent(
                new CustomEvent(`date-change-${id}`, {
                    detail: { date: newDate ? newDate.toISOString() : null },
                })
            );
        }
        onChange?.(newDate);
    };

    const handleDaySelect = (date: Date | undefined) => {
        if (!date) {
            if (required) {
                // Keep current selection when re-clicking the selected day on a required field
                if (hideTime) setIsOpen(false);
                return;
            }
            commitDate(undefined);
            return;
        }

        const newDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        if (hideTime) {
            if (selectedDate && isValid(selectedDate)) {
                // Preserve existing hours/minutes so parent (e.g. optional all-day start time) stays intact
                newDate.setHours(selectedDate.getHours(), selectedDate.getMinutes(), 0, 0);
            } else {
                newDate.setHours(0, 0, 0, 0);
            }
        } else {
            const [hours, minutes] = timeValue.split(':').map(Number);
            newDate.setHours(hours || 0, minutes || 0, 0, 0);
        }

        setDisplayMonth(newDate);
        commitDate(newDate);

        if (hideTime) {
            setIsOpen(false);
        }
    };

    const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const time = e.target.value;
        setTimeValue(time);

        if (selectedDate && isValid(selectedDate) && time) {
            const [hours, minutes] = time.split(':').map(Number);
            const newDate = new Date(selectedDate.getTime());
            newDate.setHours(hours || 0, minutes || 0, 0, 0);
            commitDate(newDate);
        }
    };

    const handleClear = (e: React.MouseEvent) => {
        e.stopPropagation();
        commitDate(undefined);
        if (defaultMonth && isValid(defaultMonth)) {
            setDisplayMonth(defaultMonth);
        }
    };

    const toggleOpen = () => {
        if (!isOpen) {
            // Always open on the currently selected date's month, or defaultMonth, or today
            const targetMonth =
                (selectedDate && isValid(selectedDate) && selectedDate) ||
                (defaultMonth && isValid(defaultMonth) && defaultMonth) ||
                new Date();
            setDisplayMonth(targetMonth);
            if (selectedDate && isValid(selectedDate)) {
                setTimeValue(format(selectedDate, 'HH:mm'));
            }
        }
        setIsOpen((prev) => !prev);
    };

    const formattedDate =
        selectedDate && isValid(selectedDate)
            ? format(selectedDate, hideTime ? 'dd/MM/yyyy' : 'dd/MM/yyyy HH:mm', { locale: fr })
            : '';

    const disabledMatcher = minDate ? { before: startOfDay(minDate) } : undefined;

    return (
        <div className="relative" ref={containerRef}>
            <style>{`
                .rdp-root {
                    --rdp-accent-color: #E9870F;
                    --rdp-accent-background-color: rgba(233, 135, 15, 0.15);
                    --rdp-today-color: #E9870F;
                    --rdp-day-height: 38px;
                    --rdp-day-width: 38px;
                    --rdp-day_button-height: 36px;
                    --rdp-day_button-width: 36px;
                    --rdp-day_button-border-radius: 0.5rem;
                    --rdp-selected-border: 2px solid #E9870F;
                    --rdp-nav_button-height: 32px;
                    --rdp-nav_button-width: 32px;
                    --rdp-nav-height: 38px;
                    --rdp-disabled-opacity: 0.25;
                    --rdp-weekday-opacity: 0.65;
                    margin: 0;
                    color: #f1f5f9;
                    font-size: 0.875rem;
                }
                .rdp-month_caption {
                    font-size: 0.95rem;
                    font-weight: 600;
                    color: #f1f5f9;
                    text-transform: capitalize;
                }
                .rdp-dropdowns {
                    gap: 0.375rem;
                }
                .rdp-dropdown_root {
                    background-color: rgba(15, 23, 42, 0.85);
                    border: 1px solid rgba(51, 65, 85, 0.7);
                    border-radius: 0.5rem;
                    padding: 0.2rem 0.45rem;
                    transition: border-color 0.15s;
                }
                .rdp-dropdown_root:hover {
                    border-color: rgba(233, 135, 15, 0.6);
                }
                .rdp-dropdown {
                    background-color: #0b1120;
                    color: #f1f5f9;
                    color-scheme: dark;
                }
                .rdp-dropdown option {
                    background-color: #0b1120;
                    color: #f1f5f9;
                }
                .rdp-caption_label {
                    font-size: 0.85rem;
                    font-weight: 600;
                    color: #f1f5f9;
                    gap: 0.2rem;
                    text-transform: capitalize;
                }
                .rdp-chevron {
                    fill: #E9870F;
                }
                .rdp-button_previous,
                .rdp-button_next {
                    border-radius: 0.5rem;
                    transition: background-color 0.15s;
                }
                .rdp-button_previous:hover:not(:disabled),
                .rdp-button_next:hover:not(:disabled) {
                    background-color: rgba(233, 135, 15, 0.15);
                }
                .rdp-weekday {
                    color: #94a3b8;
                    font-size: 0.75rem;
                    font-weight: 500;
                }
                .rdp-day_button:hover:not(:disabled) {
                    background-color: rgba(233, 135, 15, 0.18);
                }
                .rdp-selected .rdp-day_button {
                    background-color: #E9870F;
                    color: #020617;
                    font-weight: 700;
                    border-color: #E9870F;
                }
                .rdp-selected .rdp-day_button:hover {
                    background-color: #f59e0b;
                }
                .rdp-today:not(.rdp-selected) .rdp-day_button {
                    color: #E9870F;
                    font-weight: 700;
                    border: 1px solid rgba(233, 135, 15, 0.45);
                }
                .dtp-time-input {
                    color-scheme: dark;
                }
            `}</style>

            {label && (
                <label className="block text-sm font-medium text-rift-300 mb-2">{label}</label>
            )}

            <input
                type="hidden"
                name={name}
                id={id}
                value={hiddenDateValue}
                required={required}
            />

            <div className="relative flex items-center">
                <button
                    type="button"
                    onClick={toggleOpen}
                    className={`w-full px-4 py-2.5 rounded-lg bg-rift-950 border text-left flex items-center justify-between gap-2 transition-colors ${
                        isOpen
                            ? 'border-accent-spirit/60 ring-1 ring-accent-spirit/30'
                            : 'border-rift-700/50 hover:border-rift-600'
                    }`}
                >
                    <span className={formattedDate ? 'text-rift-100' : 'text-rift-600'}>
                        {formattedDate || placeholder || 'Choisir une date...'}
                    </span>
                    <span className="flex items-center gap-1.5 text-rift-500 shrink-0">
                        {clearable && !required && selectedDate && (
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={handleClear}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleClear(e as unknown as React.MouseEvent);
                                    }
                                }}
                                title="Effacer la date"
                                aria-label="Effacer la date"
                                className="p-0.5 rounded hover:bg-rift-800 hover:text-rift-200 transition-colors"
                            >
                                <svg
                                    className="w-4 h-4"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={2}
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M6 18L18 6M6 6l12 12"
                                    />
                                </svg>
                            </span>
                        )}
                        <svg
                            className="w-5 h-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={1.5}
                                d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                            />
                        </svg>
                    </span>
                </button>
            </div>

            {isOpen && (
                <div className="absolute top-full left-0 z-50 mt-2 p-3.5 bg-rift-900 border border-rift-700 rounded-xl shadow-2xl flex flex-col gap-3 min-w-[300px]">
                    <div className="flex justify-center bg-rift-950/60 rounded-lg p-2">
                        <DayPicker
                            mode="single"
                            captionLayout="dropdown"
                            startMonth={startMonth}
                            endMonth={endMonth}
                            month={displayMonth}
                            onMonthChange={setDisplayMonth}
                            selected={selectedDate}
                            onSelect={handleDaySelect}
                            disabled={disabledMatcher}
                            locale={fr}
                            weekStartsOn={1}
                        />
                    </div>

                    {!hideTime && (
                        <div className="flex items-center gap-3 pt-2.5 border-t border-rift-800">
                            <span className="text-sm text-rift-400 font-medium">Heure :</span>
                            <input
                                type="time"
                                value={timeValue}
                                onChange={handleTimeChange}
                                className="dtp-time-input bg-rift-950 border border-rift-700 rounded-lg px-3 py-1.5 text-sm text-rift-100 focus:outline-none focus:border-accent-spirit/60"
                            />
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="ml-auto px-3 py-1.5 rounded-lg bg-accent-spirit/15 text-xs font-bold text-accent-spirit hover:bg-accent-spirit/25 uppercase tracking-wider transition-colors"
                            >
                                Valider
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
