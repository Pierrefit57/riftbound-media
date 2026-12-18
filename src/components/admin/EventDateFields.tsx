import React, { useState } from 'react';
import { format, isSameDay, isValid, parseISO, startOfDay } from 'date-fns';
import DateTimePicker from './DateTimePicker';

interface EventDateFieldsProps {
    initialStartDate?: string | null;
    initialEndDate?: string | null;
    initialAllDay?: boolean;
}

function parseInitialDate(value?: string | null): Date | undefined {
    if (!value) return undefined;
    // Handle YYYY-MM-DD as local midnight (parseISO does this in date-fns v4)
    const d = parseISO(value);
    return isValid(d) ? d : undefined;
}

function getTimeString(date: Date | undefined): string {
    if (!date || !isValid(date)) return '';
    const formatted = format(date, 'HH:mm');
    return formatted === '00:00' ? '' : formatted;
}

function withTime(date: Date, timeStr: string): Date {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (timeStr) {
        const [h, m] = timeStr.split(':').map(Number);
        next.setHours(h || 0, m || 0, 0, 0);
    } else {
        next.setHours(0, 0, 0, 0);
    }
    return next;
}

export default function EventDateFields({
    initialStartDate,
    initialEndDate,
    initialAllDay = true,
}: EventDateFieldsProps) {
    const [allDay, setAllDay] = useState<boolean>(initialAllDay);

    const [startDate, setStartDate] = useState<Date | undefined>(() => {
        const parsed = parseInitialDate(initialStartDate);
        if (parsed) return parsed;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return today;
    });

    const [optionalStartTime, setOptionalStartTime] = useState<string>(() => {
        if (!initialAllDay) return '';
        const parsed = parseInitialDate(initialStartDate);
        return getTimeString(parsed);
    });

    const [endDate, setEndDate] = useState<Date | undefined>(() => {
        const parsedEnd = parseInitialDate(initialEndDate);
        if (!parsedEnd) return undefined;
        const parsedStart = parseInitialDate(initialStartDate);
        // Clean up legacy single-day all-day events where end_date was duplicated from start_date
        if (initialAllDay && parsedStart && isSameDay(parsedStart, parsedEnd)) {
            return undefined;
        }
        return parsedEnd;
    });

    const handleAllDayChange = (checked: boolean) => {
        setAllDay(checked);

        if (checked) {
            const currentTime = getTimeString(startDate);
            setOptionalStartTime(currentTime);

            if (endDate) {
                if (startDate && isSameDay(startDate, endDate)) {
                    setEndDate(undefined);
                } else {
                    setEndDate(startOfDay(endDate));
                }
            }
        } else {
            // Keep the existing start time instead of resetting to 00:00
            if (startDate && optionalStartTime) {
                const updatedStart = withTime(startDate, optionalStartTime);
                setStartDate(updatedStart);
                if (endDate && endDate.getTime() < updatedStart.getTime()) {
                    setEndDate(new Date(updatedStart.getTime()));
                }
            } else if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
                setEndDate(new Date(startDate.getTime()));
            }
        }
    };

    const handleOptionalTimeChange = (timeStr: string) => {
        setOptionalStartTime(timeStr);
        if (startDate) {
            setStartDate(withTime(startDate, timeStr));
        }
    };

    const handleStartDateChange = (nextStart: Date | undefined) => {
        if (!nextStart) return;
        const normalizedStart = allDay ? withTime(nextStart, optionalStartTime) : nextStart;
        setStartDate(normalizedStart);

        // Only adjust endDate if it is already set AND falls before the new startDate
        if (endDate) {
            if (allDay) {
                if (startOfDay(endDate).getTime() < startOfDay(normalizedStart).getTime()) {
                    setEndDate(undefined);
                }
            } else if (endDate.getTime() < normalizedStart.getTime()) {
                setEndDate(new Date(normalizedStart.getTime()));
            }
        }
    };

    const handleEndDateChange = (nextEnd: Date | undefined) => {
        if (!nextEnd) {
            setEndDate(undefined);
            return;
        }
        if (allDay) {
            // Picking the same day as start clears the optional end date
            if (startDate && isSameDay(startDate, nextEnd)) {
                setEndDate(undefined);
            } else {
                setEndDate(startOfDay(nextEnd));
            }
        } else {
            setEndDate(nextEnd);
        }
    };

    return (
        <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="md:col-span-2 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2.5 cursor-pointer group select-none">
                    <input
                        type="checkbox"
                        id="all_day"
                        name="all_day"
                        checked={allDay}
                        onChange={(e) => handleAllDayChange(e.target.checked)}
                        className="w-4 h-4 rounded border-rift-700 bg-rift-950 text-accent-spirit accent-[#E9870F] focus:ring-accent-spirit/30 cursor-pointer"
                    />
                    <span className="text-sm font-medium text-rift-200 group-hover:text-rift-100 transition-colors">
                        Événement toute la journée
                    </span>
                </label>

                {allDay && (
                    <div className="flex items-center gap-2 bg-rift-950/70 px-2.5 py-1 rounded-lg border border-rift-800">
                        <label
                            htmlFor="all_day_time"
                            className="text-xs text-rift-400 font-medium whitespace-nowrap"
                        >
                            Dès (optionnel) :
                        </label>
                        <input
                            type="time"
                            id="all_day_time"
                            value={optionalStartTime}
                            onChange={(e) => handleOptionalTimeChange(e.target.value)}
                            className="bg-rift-900 border border-rift-700/80 rounded px-2 py-1 text-xs text-rift-100 focus:outline-none focus:border-accent-spirit/60 [color-scheme:dark]"
                        />
                        {optionalStartTime && (
                            <button
                                type="button"
                                onClick={() => handleOptionalTimeChange('')}
                                title="Retirer l'heure de début"
                                aria-label="Retirer l'heure de début"
                                className="p-0.5 rounded text-rift-400 hover:text-rift-100 hover:bg-rift-800 transition-colors"
                            >
                                <svg
                                    className="w-3.5 h-3.5"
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
                            </button>
                        )}
                    </div>
                )}
            </div>

            <div>
                <DateTimePicker
                    id="start_date"
                    name="start_date"
                    label="Date de début"
                    value={startDate}
                    hideTime={allDay}
                    required
                    onChange={handleStartDateChange}
                />
            </div>

            <div>
                <DateTimePicker
                    id="end_date"
                    name="end_date"
                    label="Date de fin (optionnelle)"
                    value={endDate}
                    hideTime={allDay}
                    clearable
                    minDate={startDate}
                    defaultMonth={startDate}
                    placeholder={allDay ? 'Même jour' : 'Optionnelle...'}
                    onChange={handleEndDateChange}
                />
            </div>
        </div>
    );
}
