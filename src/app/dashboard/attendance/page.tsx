"use client";

import { useState, useEffect, useRef } from "react";
import { AppDatePicker } from "@/components/ui/AppDatePicker";
import { API_BASE_URL } from "@/lib/api";
import { getUser, authFetch } from "@/lib/auth";
import { useRbac } from "@/lib/rbac";
import { useReadOnlySession, READ_ONLY_TITLE } from "@/lib/support-session";
import { Loader } from "@/components/ui/Loader";
import { StudentDetailsModal } from "@/components/StudentDetailsModal";
import StudentAttendanceModal from "@/components/StudentAttendanceModal";
import { PieChart, Pie, ResponsiveContainer, Legend, Tooltip } from "recharts";
import { ATTENDANCE_TONE } from "@/lib/attendanceColors";
import { CHART_TOOLTIP } from "@/lib/chartTokens";
import { useMemo } from "react";
import { sortByName } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { INTL_LOCALE, type Locale } from "@/i18n/config";

interface Student {
    id: number;
    firstName: string;
    lastName: string;
    rollNo?: number;
}

interface Section {
    id: number;
    name: string;
}

interface ClassData {
    id: number;
    name: string;
}

export default function AttendancePage() {
    const user = getUser();
    const { isSubAdmin } = useRbac();
    const readOnly = useReadOnlySession();
    const t = useTranslations("attendance");
    const tc = useTranslations("common");
    const locale = useLocale() as Locale;

    // Lightweight class list (id + name only) — loaded once on mount
    const [classes, setClasses] = useState<ClassData[]>([]);
    const [loadingClasses, setLoadingClasses] = useState(true);

    // Sections loaded lazily when a class is chosen
    const [sections, setSections] = useState<Section[]>([]);
    const [loadingSections, setLoadingSections] = useState(false);

    // Deep link from the daily register board on /dashboard/reports, which sends
    // the owner straight from "3-B is empty" to this screen with the slot already
    // chosen. Read straight off `window.location` rather than `useSearchParams`,
    // which would force a Suspense boundary around this whole client page.
    const initialParams = useMemo(() => {
        if (typeof window === "undefined") return { classId: "", sectionId: "", date: null as string | null };
        const params = new URLSearchParams(window.location.search);
        return {
            classId: params.get("classId") || "",
            sectionId: params.get("sectionId") || "",
            date: params.get("date"),
        };
    }, []);

    const [selectedClassId, setSelectedClassId] = useState(initialParams.classId);
    const [selectedSectionId, setSelectedSectionId] = useState("");
    // The class-change effect below clears the section on every run, so an incoming
    // section can't just be the initial state — it has to wait for that class's
    // sections to load and then be applied once.
    const pendingSectionRef = useRef<string | null>(initialParams.sectionId || null);
    // Use local date (not UTC) so the default "today" matches the teacher's wall clock.
    // `toISOString()` would shift to UTC and produce yesterday's date in IST after ~6:30pm local.
    const [selectedDate, setSelectedDate] = useState(() => {
        if (initialParams.date) return initialParams.date;
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    const [activeSession, setActiveSession] = useState<any>(null);
    const [loadingSession, setLoadingSession] = useState(true);

    const [students, setStudents] = useState<Student[]>([]);
    const [loadingStudents, setLoadingStudents] = useState(false);

    // Filters for displayed students
    const [filterSearchQuery, setFilterSearchQuery] = useState("");
    
    // Sorting states
    const [sortColumn, setSortColumn] = useState<keyof Student>('id');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

    const [attendanceRecords, setAttendanceRecords] = useState<Record<number, { status: string, remarks: string }>>({});
    const [existingAttendance, setExistingAttendance] = useState<any>(null);

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState({ text: "", type: "" });

    // For Modals
    const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
    const [studentDetails, setStudentDetails] = useState<any>(null);
    const [loadingStudentDetails, setLoadingStudentDetails] = useState(false);

    const [attendanceModalStudentId, setAttendanceModalStudentId] = useState<number | null>(null);
    const [attendanceModalStudentName, setAttendanceModalStudentName] = useState<string>("");

    // Holiday State Check
    const [activeHolidayInfo, setActiveHolidayInfo] = useState<{ description: string } | null>(null);

    // Fetch lightweight class list on mount
    useEffect(() => {
        const fetchClasses = async () => {
            setLoadingClasses(true);
            try {
                const res = await authFetch(`${API_BASE_URL}/classes/names-only`);
                if (res.ok) {
                    const data = await res.json();
                    setClasses(sortByName(data));
                }
            } catch (err) {
                console.error("Failed to fetch classes", err);
            } finally {
                setLoadingClasses(false);
            }
        };
        fetchClasses();
    }, []);

    // Fetch relevant academic session based on date
    useEffect(() => {
        const fetchSession = async () => {
            setLoadingSession(true);
            try {
                const res = await authFetch(`${API_BASE_URL}/academic-sessions/by-date?date=${selectedDate}`);
                if (res.ok) {
                    const sessionData = await res.json();
                    setActiveSession(sessionData);
                } else {
                    setActiveSession(null);
                }
            } catch (err) {
                console.error("Failed to fetch active session for date", err);
                setActiveSession(null);
            } finally {
                setLoadingSession(false);
            }
        };
        fetchSession();
    }, [selectedDate]);

    // When class changes: reset section/students and fetch sections for chosen class
    useEffect(() => {
        setSelectedSectionId("");
        setSections([]);
        setStudents([]);
        setAttendanceRecords({});
        setExistingAttendance(null);

        if (!selectedClassId) return;

        const fetchSections = async () => {
            setLoadingSections(true);
            try {
                const res = await authFetch(`${API_BASE_URL}/classes/${selectedClassId}/sections`);
                if (res.ok) {
                    const data = await res.json();
                    setSections(data);
                    // Apply a deep-linked section exactly once — after this, changing
                    // class manually behaves normally and clears the section.
                    if (pendingSectionRef.current) {
                        const wanted = pendingSectionRef.current;
                        pendingSectionRef.current = null;
                        if (data.some((s: Section) => String(s.id) === wanted)) {
                            setSelectedSectionId(wanted);
                        }
                    }
                }
            } catch (err) {
                console.error("Failed to fetch sections", err);
            } finally {
                setLoadingSections(false);
            }
        };
        fetchSections();
    }, [selectedClassId]);



    // Handle Section Selection Change and Student Fetching
    useEffect(() => {
        const fetchStudents = async () => {
            if (selectedClassId && selectedSectionId && activeSession) {
                setLoadingStudents(true);
                try {
                    const res = await authFetch(`${API_BASE_URL}/students?classId=${selectedClassId}&sectionId=${selectedSectionId}&academicSessionId=${activeSession.id}`);
                    if (res.ok) {
                        const data = await res.json();
                        setStudents(data);
                    } else {
                        setStudents([]);
                    }
                } catch (err) {
                    console.error("Failed to fetch enrolled students", err);
                    setStudents([]);
                } finally {
                    setLoadingStudents(false);
                }
            } else {
                setStudents([]);
            }
        };
        fetchStudents();
    }, [selectedClassId, selectedSectionId, activeSession]);

    // Fetch existing attendance for selected date and section
    useEffect(() => {
        const fetchAttendance = async () => {
            if (!selectedClassId || !selectedSectionId || !selectedDate) return;

            try {
                setLoading(true);
                const res = await authFetch(`${API_BASE_URL}/attendance/class/${selectedClassId}/section/${selectedSectionId}?date=${selectedDate}`);
                
                if (!res.ok) {
                    throw new Error("Attendance not found");
                }

                const data = await res.json();

                if (data && data.id) {
                    setExistingAttendance(data);
                    // Populate records
                    const records: Record<number, { status: string, remarks: string }> = {};
                    data.studentAttendances.forEach((sa: any) => {
                        records[sa.student.id] = { status: sa.status, remarks: sa.remarks || "" };
                    });

                    // Fill in any students missing from the record
                    students.forEach(s => {
                        if (!records[s.id]) {
                            records[s.id] = { status: "PRESENT", remarks: "" };
                        }
                    });

                    setAttendanceRecords(records);
                }
            } catch {
                // If 404 or error, reset state properly
                setExistingAttendance(null);
                const targetDate = new Date(selectedDate);
                targetDate.setHours(0, 0, 0, 0);
                const isSunday = targetDate.getDay() === 0;

                const records: Record<number, { status: string, remarks: string }> = {};
                students.forEach(s => {
                    records[s.id] = { status: isSunday ? "HOLIDAY" : "PRESENT", remarks: "" };
                });
                setAttendanceRecords(records);
            } finally {
                setLoading(false);
            }
        };

        const fetchHolidayForDate = async () => {
            if (!selectedClassId || !selectedDate) {
                setActiveHolidayInfo(null);
                return;
            }
            try {
                // Fetch all applicable holidays or via an endpoint filtered by date
                const res = await authFetch(`${API_BASE_URL}/holidays`);
                if (res.ok) {
                    const holidays = await res.json();

                    const targetDate = new Date(selectedDate);
                    targetDate.setHours(0, 0, 0, 0);

                    if (targetDate.getDay() === 0) {
                        setActiveHolidayInfo({ description: t("page.sundayOff") });
                        return;
                    }

                    const foundHoliday = holidays.find((h: any) => {
                        const start = new Date(h.startDate);
                        start.setHours(0, 0, 0, 0);
                        const end = new Date(h.endDate);
                        end.setHours(0, 0, 0, 0);

                        // Check if current date falls within holiday bounds
                        const isDateInRange = targetDate >= start && targetDate <= end;
                        if (!isDateInRange) return false;

                        // Check if it's entire school or matches our class id
                        if (h.isEntireSchool) return true;

                        return h.classes?.some((c: any) => c.id.toString() === selectedClassId);
                    });

                    if (foundHoliday) {
                        setActiveHolidayInfo({ description: foundHoliday.description });
                        // Update UI default state explicitly to HOLIDAY if not already saved to DB differently
                        setAttendanceRecords(prev => {
                            const updated = { ...prev };
                            Object.keys(updated).forEach(id => {
                                if (updated[Number(id)].status === 'PRESENT') {
                                    updated[Number(id)].status = 'HOLIDAY';
                                }
                            });
                            return updated;
                        });
                    } else {
                        setActiveHolidayInfo(null);
                    }
                }
            } catch (e) {
                console.error("Failed to fetch holidays", e);
            }
        };

        if (students.length > 0) {
            fetchAttendance();
            fetchHolidayForDate();
        }
    }, [selectedClassId, selectedSectionId, selectedDate, students, t]);

    const handleStatusChange = (studentId: number, status: string) => {
        setAttendanceRecords(prev => ({
            ...prev,
            [studentId]: { ...prev[studentId], status }
        }));
    };

    const handleRemarksChange = (studentId: number, remarks: string) => {
        setAttendanceRecords(prev => ({
            ...prev,
            [studentId]: { ...prev[studentId], remarks }
        }));
    };

    const openStudentModal = async (studentId: number) => {
        setSelectedStudentId(studentId);
        setLoadingStudentDetails(true);
        try {
            const res = await authFetch(`${API_BASE_URL}/students/${studentId}`);
            if (res.ok) {
                const data = await res.json();
                setStudentDetails(data);
            }
        } catch (err) {
            console.error("Failed to fetch student details", err);
        } finally {
            setLoadingStudentDetails(false);
        }
    };

    const closeStudentModal = () => {
        setSelectedStudentId(null);
        setStudentDetails(null);
    };

    const markAll = (status: string) => {
        const newRecords = { ...attendanceRecords };
        students.forEach(s => {
            if (newRecords[s.id]) {
                newRecords[s.id].status = status;
            } else {
                newRecords[s.id] = { status, remarks: "" };
            }
        });
        setAttendanceRecords(newRecords);
    };

    // Calculate chart data
    const getChartData = () => {
        if (!existingAttendance || students.length === 0) return [];
        const stats = { PRESENT: 0, ABSENT: 0, LEAVE: 0, LATE: 0, HALF_DAY: 0, HOLIDAY: 0 };
        Object.values(attendanceRecords).forEach(record => {
            if (record.status in stats) {
                stats[record.status as keyof typeof stats]++;
            }
        });

        return [
            // Status colour comes from ATTENDANCE_TONE, never a literal: the
            // donut sits beside a calendar and a legend that read the same
            // statuses, and three separate lists of hexes is how they drift.
            { name: t(ATTENDANCE_TONE.PRESENT.labelKey), value: stats.PRESENT, color: ATTENDANCE_TONE.PRESENT.fill, fill: ATTENDANCE_TONE.PRESENT.fill },
            { name: t(ATTENDANCE_TONE.ABSENT.labelKey), value: stats.ABSENT, color: ATTENDANCE_TONE.ABSENT.fill, fill: ATTENDANCE_TONE.ABSENT.fill },
            { name: t(ATTENDANCE_TONE.LEAVE.labelKey), value: stats.LEAVE, color: ATTENDANCE_TONE.LEAVE.fill, fill: ATTENDANCE_TONE.LEAVE.fill },
            { name: t(ATTENDANCE_TONE.LATE.labelKey), value: stats.LATE, color: ATTENDANCE_TONE.LATE.fill, fill: ATTENDANCE_TONE.LATE.fill },
            { name: t(ATTENDANCE_TONE.HALF_DAY.labelKey), value: stats.HALF_DAY, color: ATTENDANCE_TONE.HALF_DAY.fill, fill: ATTENDANCE_TONE.HALF_DAY.fill },
            { name: t(ATTENDANCE_TONE.HOLIDAY.labelKey), value: stats.HOLIDAY, color: ATTENDANCE_TONE.HOLIDAY.fill, fill: ATTENDANCE_TONE.HOLIDAY.fill }
        ].filter(item => item.value > 0);
    };

    const getAbsentStudents = () => {
        if (!existingAttendance) return [];
        return students.filter(s => {
            const status = attendanceRecords[s.id]?.status;
            return status === 'ABSENT' || status === 'HALF_DAY';
        });
    };

    const disableEdit = readOnly || !!activeHolidayInfo || (existingAttendance && !isSubAdmin);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (readOnly) return;
        setMessage({ text: "", type: "" });

        const payload = {
            date: selectedDate,
            classId: parseInt(selectedClassId),
            sectionId: parseInt(selectedSectionId),
            students: students.map(student => {
                const data = attendanceRecords[student.id] || { status: 'PRESENT', remarks: '' };
                return {
                    studentId: student.id,
                    status: data.status,
                    remarks: data.remarks
                };
            })
        };

        try {
            setLoading(true);
            const res = await authFetch(`${API_BASE_URL}/attendance`, {
                method: "POST",
                body: JSON.stringify(payload)
            });

            if (!res.ok) throw new Error("Failed to submit attendance");

            const savedData = await res.json();
            setExistingAttendance(savedData);
            setMessage({ text: t("page.saved"), type: "success" });

            // clear msg after 3s
            setTimeout(() => setMessage({ text: "", type: "" }), 3000);
        } catch {
            setMessage({ text: t("page.saveFailed"), type: "error" });
        } finally {
            setLoading(false);
        }
    };

    const availableSections = sections;

    const handleSort = (column: keyof Student) => {
        if (sortColumn === column) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortColumn(column);
            setSortDirection('asc');
        }
    };

    const displayedStudents = useMemo(() => {
        const filtered = students.filter(student => {
            if (!filterSearchQuery) return true;
            const q = filterSearchQuery.toLowerCase();
            const fullName = `${student.firstName} ${student.lastName}`.toLowerCase();
            return student.id.toString().includes(q) || fullName.includes(q) || (student.rollNo && student.rollNo.toString().includes(q));
        });

        return filtered.sort((a, b) => {
            let valA: any = a[sortColumn];
            let valB: any = b[sortColumn];
            
            if (typeof valA === 'string') valA = valA.toLowerCase();
            if (typeof valB === 'string') valB = valB.toLowerCase();
            
            if (valA == null) valA = '';
            if (valB == null) valB = '';

            if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
            if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });
    }, [students, filterSearchQuery, sortColumn, sortDirection]);

    useEffect(() => {
        setFilterSearchQuery("");
    }, [selectedClassId, selectedSectionId, selectedDate]);

    if (loadingClasses) return <Loader fullScreen text={t("page.loading")} />;

    return (
        <main className="p-4 flex-1 h-full overflow-y-auto w-full max-w-7xl mx-auto relative">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <div className="flex items-center gap-4">
                    <h1 className="font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-ink">{t("page.heading")}</h1>
                </div>
                {activeSession && (
                    <div className="bg-indigo-50 border border-indigo-100 px-4 py-2 rounded-lg w-full sm:w-auto flex justify-between sm:justify-start items-center">
                        <span className="text-sm text-indigo-600 font-medium">{t("page.activeSession")}</span>
                        <span className="ml-2 text-indigo-900 font-bold">{activeSession.name}</span>
                    </div>
                )}
            </div>

            {loadingSession && <p className="text-sm text-gray-500 mb-4 animate-pulse">{t("page.loadingSession")}</p>}

            {/* Error Message */}
            {message.text && (
                <div className={`p-4 mb-6 text-sm rounded-lg ${message.type === 'error' ? 'text-red-800 bg-red-100' : 'text-green-800 bg-green-100'}`}>
                    {message.text}
                </div>
            )}

            {/* Filters Form */}
            <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200 mb-6 relative z-10">
                <form className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    <div>
                        <label className="block mb-2 text-sm font-medium text-gray-900">{tc("field.date")}</label>
                        <AppDatePicker
                            value={selectedDate}
                            onChange={(v) => setSelectedDate(v)}
                            required
                        />
                    </div>
                    <div>
                        <label className="block mb-2 text-sm font-medium text-gray-900">{t("page.takenBy")}</label>
                        <input
                            type="text"
                            value={existingAttendance
                                ? (existingAttendance.takenBy ? `${existingAttendance.takenBy.firstName} ${existingAttendance.takenBy.lastName}` : t("page.unknown"))
                                : (user ? `${user.firstName} ${user.lastName}` : t("page.unknown"))}
                            className="bg-gray-100 border border-gray-300 text-gray-500 text-sm rounded-lg block w-full p-2.5 cursor-not-allowed"
                            disabled
                        />
                    </div>
                    <div>
                        <label className="block mb-2 text-sm font-medium text-gray-900">{tc("field.class")}</label>
                        <select
                            value={selectedClassId}
                            onChange={(e) => setSelectedClassId(e.target.value)}
                            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-brand/40 focus:border-brand block w-full p-2.5"
                            required
                        >
                            <option value="">{t("page.selectClass")}</option>
                            {classes.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block mb-2 text-sm font-medium text-gray-900">{tc("field.section")}</label>
                        <select
                            value={selectedSectionId}
                            onChange={(e) => setSelectedSectionId(e.target.value)}
                            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-brand/40 focus:border-brand block w-full p-2.5"
                            disabled={!selectedClassId || loadingSections}
                            required
                        >
                            <option value="">{loadingSections ? t("page.loadingSections") : t("page.selectSection")}</option>
                            {availableSections.map((s: any) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>
                </form>
                
                {/* Search Filters Row */}
                {students.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-slate-100 flex gap-4">
                        <div className="flex-1 max-w-md">
                            <label className="block text-xs font-medium text-gray-700 mb-1">{t("page.searchStudent")}</label>
                            <input 
                                type="text" 
                                placeholder={t("page.searchPlaceholder")} 
                                value={filterSearchQuery}
                                onChange={(e) => setFilterSearchQuery(e.target.value)}
                                className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-brand/40 focus:border-brand block w-full p-2"
                            />
                        </div>
                        {filterSearchQuery && (
                            <div className="flex items-end">
                                <button 
                                    type="button" 
                                    onClick={() => setFilterSearchQuery('')}
                                    className="px-3 py-2 text-sm font-medium text-gray-600 bg-gray-100 border border-gray-200 rounded-lg hover:bg-gray-200"
                                >
                                    {t("page.clearFilter")}
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {loadingStudents && (
                <div className="flex justify-center py-12">
                    <Loader text={t("page.loadingStudents")} />
                </div>
            )}

            {selectedClassId && selectedSectionId && !loadingStudents && (
                <div className="space-y-6 relative z-0">
                    {/* Insights Dashboard (Only show if attendance is existing) */}
                    {existingAttendance && students.length > 0 && (
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            {/* Consolidated Report & Chart */}
                            <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200 lg:col-span-2 flex flex-col md:flex-row items-center gap-8 min-w-0">
                                <div className="flex-1 w-full min-w-0">
                                    <h3 className="text-lg font-bold text-slate-800 mb-4">{t("page.consolidatedReport")}</h3>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                        <div className="bg-blue-50 p-4 rounded-lg border border-blue-100 text-center">
                                            <p className="text-xs text-blue-600 font-bold uppercase">{tc("field.total")}</p>
                                            <p className="text-2xl font-black text-blue-900">{students.length}</p>
                                        </div>
                                        <div className="bg-green-50 p-4 rounded-lg border border-green-100 text-center">
                                            <p className="text-xs text-green-600 font-bold uppercase">{t(ATTENDANCE_TONE.PRESENT.labelKey)}</p>
                                            <p className="text-2xl font-black text-green-900">
                                                {Object.values(attendanceRecords).filter(r => r.status === 'PRESENT').length}
                                            </p>
                                        </div>
                                        <div className="bg-red-50 p-4 rounded-lg border border-red-100 text-center">
                                            <p className="text-xs text-red-600 font-bold uppercase">{t(ATTENDANCE_TONE.ABSENT.labelKey)}</p>
                                            <p className="text-2xl font-black text-red-900">
                                                {Object.values(attendanceRecords).filter(r => r.status === 'ABSENT').length}
                                            </p>
                                        </div>
                                        <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-100 text-center">
                                            <p className="text-xs text-yellow-600 font-bold uppercase">{t("page.other")}</p>
                                            <p className="text-2xl font-black text-yellow-900">
                                                {Object.values(attendanceRecords).filter(r => r.status === 'LATE' || r.status === 'HALF_DAY' || r.status === 'LEAVE' || r.status === 'HOLIDAY').length}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                <div className="w-48 h-48 md:w-64 md:h-64">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={getChartData()}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={60}
                                                outerRadius={80}
                                                paddingAngle={5}
                                                dataKey="value"
                                            />
                                            <Tooltip {...CHART_TOOLTIP} />
                                            <Legend verticalAlign="bottom" height={36} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            {activeHolidayInfo && (
                                <div className="mt-4 p-4 text-sm text-yellow-800 rounded-lg bg-yellow-50 border border-yellow-200" role="alert">
                                    {t.rich("page.holidayNotice", {
                                        description: activeHolidayInfo.description,
                                        b: (c) => <span className="font-bold mr-2">{c}</span>,
                                    })}
                                </div>
                            )}

                            {/* Absentee List Widget */}
                            <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200 lg:col-span-1 h-full max-h-75 flex flex-col">
                                <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center justify-between">
                                    <span>{t("page.absentOnLeave")}</span>
                                    <span className="bg-red-100 text-red-700 text-xs px-2 py-1 rounded-full font-bold">
                                        {getAbsentStudents().length}
                                    </span>
                                </h3>
                                <div className="overflow-y-auto flex-1 pr-2 space-y-3 custom-scrollbar">
                                    {getAbsentStudents().length === 0 ? (
                                        <p className="text-sm text-gray-500 italic text-center py-8">{t("page.everyonePresent")}</p>
                                    ) : (
                                        getAbsentStudents().map(student => (
                                            <div key={student.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100 hover:bg-gray-100 transition-colors">
                                                <div className="flex flex-col">
                                                    <span className="font-semibold text-gray-800 text-sm">{student.firstName} {student.lastName}</span>
                                                    <span className="text-xs text-gray-500">{t("page.rollNo", { roll: student.rollNo || student.id })}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Main Attendance Table */}
                    <div className="bg-white p-6 rounded-lg shadow-sm border border-slate-200">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                            <div>
                                <h2 className="text-xl font-bold text-slate-800">
                                    {t("page.studentList", { count: students.length })}
                                </h2>
                                {existingAttendance && (
                                    <div className="text-sm text-gray-600 mt-1">
                                        <p>{t.rich("page.initiallySavedBy", { name: existingAttendance.takenBy ? `${existingAttendance.takenBy.firstName} ${existingAttendance.takenBy.lastName}` : t("page.unknown"), b: (c) => <span className="font-semibold">{c}</span> })}</p>
                                        {existingAttendance.updatedBy && (
                                            <p>{t.rich("page.lastUpdatedBy", { name: `${existingAttendance.updatedBy.firstName} ${existingAttendance.updatedBy.lastName}`, time: new Date(existingAttendance.updatedAt).toLocaleString(INTL_LOCALE[locale]), b: (c) => <span className="font-semibold">{c}</span> })}</p>
                                        )}
                                        {!existingAttendance.updatedBy && (
                                            <p>{t.rich("page.savedAt", { time: new Date(existingAttendance.timestamp).toLocaleString(INTL_LOCALE[locale]), b: (c) => <span className="font-semibold">{c}</span> })}</p>
                                        )}                        </div>
                                )}
                            </div>
                            <div className="flex bg-gray-100 p-1 rounded-lg">
                                <button
                                    type="button"
                                    onClick={() => markAll('PRESENT')}
                                    disabled={disableEdit}
                                    className={`px-4 py-2 text-sm font-medium rounded-md border transition-colors ${disableEdit ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed shadow-none' : 'bg-white text-green-700 shadow-sm border-gray-200 hover:bg-gray-50'}`}
                                >
                                    {t("page.markAllPresent")}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => markAll('ABSENT')}
                                    disabled={disableEdit}
                                    className={`px-4 py-2 ml-2 text-sm font-medium rounded-md border transition-colors ${disableEdit ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed shadow-none' : 'bg-white text-red-700 shadow-sm border-gray-200 hover:bg-gray-50'}`}
                                >
                                    {t("page.markAllAbsent")}
                                </button>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 bg-gray-50 px-3 py-2 rounded-lg border border-gray-200 mb-4">
                            <span className="font-semibold text-gray-700">{t("page.legend")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-green-500"></span> {t("page.legendPresent")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500"></span> {t("page.legendAbsent")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500"></span> {t("page.legendLeave")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-yellow-400"></span> {t("page.legendLate")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-purple-500"></span> {t("page.legendHalfDay")}</span>
                            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-sky-500"></span> {t("page.legendHoliday")}</span>
                        </div>

                        {students.length === 0 && !loading && (
                            <div className="text-center py-8 text-gray-500">{t("page.noStudents")}</div>
                        )}

                        {students.length > 0 && (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left text-gray-500">
                                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                        <tr>
                                            <th scope="col" className="hidden sm:table-cell px-6 py-3 cursor-pointer hover:bg-gray-200 transition-colors group select-none" onClick={() => handleSort('id')}>
                                                <div className="flex items-center gap-1">
                                                    {t("page.colId")} 
                                                    <span className="text-gray-400 text-xs">
                                                        {sortColumn === 'id' ? (sortDirection === 'asc' ? '↑' : '↓') : <span className="opacity-0 group-hover:opacity-50">↕</span>}
                                                    </span>
                                                </div>
                                            </th>
                                            <th scope="col" className="px-2 sm:px-6 py-3 cursor-pointer hover:bg-gray-200 transition-colors group select-none" onClick={() => handleSort('rollNo')}>
                                                <div className="flex items-center gap-1">
                                                    {tc("field.rollNo")} 
                                                    <span className="text-gray-400 text-xs">
                                                        {sortColumn === 'rollNo' ? (sortDirection === 'asc' ? '↑' : '↓') : <span className="opacity-0 group-hover:opacity-50">↕</span>}
                                                    </span>
                                                </div>
                                            </th>
                                            <th scope="col" className="px-2 sm:px-6 py-3 cursor-pointer hover:bg-gray-200 transition-colors group select-none" onClick={() => handleSort('firstName')}>
                                                <div className="flex items-center gap-1">
                                                    {tc("field.name")} 
                                                    <span className="text-gray-400 text-xs">
                                                        {sortColumn === 'firstName' ? (sortDirection === 'asc' ? '↑' : '↓') : <span className="opacity-0 group-hover:opacity-50">↕</span>}
                                                    </span>
                                                </div>
                                            </th>
                                            <th scope="col" className="px-2 sm:px-6 py-3 text-center">{tc("field.status")}</th>
                                            <th scope="col" className="px-2 sm:px-6 py-3">{tc("field.remarks")}</th>
                                            <th scope="col" className="px-2 sm:px-6 py-3 text-center">{t("page.colAttendance")}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {displayedStudents.map((student) => {
                                            const record = attendanceRecords[student.id] || { status: 'PRESENT', remarks: '' };
                                            return (
                                                <tr key={student.id} className="bg-white border-b hover:bg-gray-50 transition-colors">
                                                    <td className="hidden sm:table-cell px-6 py-4 font-medium text-blue-600 whitespace-nowrap">
                                                        {student.id}
                                                    </td>
                                                    <td className="px-2 sm:px-6 py-4 font-bold text-gray-600 whitespace-nowrap">
                                                        {student.rollNo || '-'}
                                                    </td>
                                                    <td className="px-2 sm:px-6 py-4 font-medium text-gray-900">
                                                        <button
                                                            onClick={(e) => { e.preventDefault(); openStudentModal(student.id); }}
                                                            className="hover:underline text-blue-600 hover:text-blue-800 text-left"
                                                        >
                                                            {student.firstName} {student.lastName}
                                                        </button>
                                                    </td>
                                                    <td className="px-2 sm:px-6 py-4 text-center">
                                                        {/* Two rows of three on a phone, so all six fit beside the name; one joined row from sm up. */}
                                                        <div className="inline-grid grid-cols-[repeat(3,auto)] gap-1 sm:inline-flex sm:gap-0 rounded-md sm:shadow-sm" role="group">
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'PRESENT')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none sm:rounded-s-lg focus:z-10 focus:ring-2 ${record.status === 'PRESENT' ? 'bg-green-500 text-white border-green-500' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                P
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'ABSENT')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none focus:z-10 focus:ring-2 ${record.status === 'ABSENT' ? 'bg-red-500 text-white border-red-500' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                A
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'LEAVE')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none focus:z-10 focus:ring-2 ${record.status === 'LEAVE' ? 'bg-blue-500 text-white border-blue-500' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                L
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'LATE')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none focus:z-10 focus:ring-2 ${record.status === 'LATE' ? 'bg-yellow-400 text-white border-yellow-400' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                LT
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'HALF_DAY')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none focus:z-10 focus:ring-2 ${record.status === 'HALF_DAY' ? 'bg-purple-500 text-white border-purple-500' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                HD
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={disableEdit}
                                                                onClick={() => handleStatusChange(student.id, 'HOLIDAY')}
                                                                className={`min-w-9 px-2 sm:px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md sm:rounded-none sm:rounded-e-lg focus:z-10 focus:ring-2 ${record.status === 'HOLIDAY' ? 'bg-sky-500 text-white border-sky-500' : 'bg-white text-gray-900 hover:bg-gray-100 hover:text-blue-700'
                                                                    } ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            >
                                                                HL
                                                            </button>
                                                        </div>
                                                    </td>
                                                    <td className="px-2 sm:px-6 py-4">
                                                        <input
                                                            type="text"
                                                            value={record.remarks}
                                                            onChange={(e) => handleRemarksChange(student.id, e.target.value)}
                                                            placeholder={t("page.notesPlaceholder")}
                                                            disabled={disableEdit}
                                                            className={`bg-gray-50 border border-gray-300 text-gray-900 text-xs rounded-lg focus:ring-brand/40 focus:border-brand block w-full p-2 ${disableEdit ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                        />
                                                    </td>
                                                    <td className="px-2 sm:px-6 py-4 text-center">
                                                        <button
                                                            onClick={(e) => { 
                                                                e.preventDefault(); 
                                                                setAttendanceModalStudentId(student.id); 
                                                                setAttendanceModalStudentName(`${student.firstName} ${student.lastName}`); 
                                                            }}
                                                            className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-800 transition-colors bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg border border-blue-200"
                                                            title={t("page.viewAttendance")}
                                                        >
                                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                                            <span className="text-xs">{tc("action.view")}</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>

                                <div className="mt-6 flex justify-end">
                                    <button
                                        type="button"
                                        onClick={handleSubmit}
                                        disabled={loading || students.length === 0 || disableEdit}
                                        title={readOnly ? READ_ONLY_TITLE : undefined}
                                        className="text-white bg-blue-700 hover:bg-blue-800 focus:ring-4 focus:ring-brand/40 font-medium rounded-lg text-sm px-6 py-2.5 disabled:opacity-50"
                                    >
                                        {loading ? tc("action.saving") : t("page.saveAttendance")}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {selectedStudentId && (
                <StudentDetailsModal
                    student={studentDetails}
                    isLoading={loadingStudentDetails}
                    onClose={closeStudentModal}
                />
            )}

            {attendanceModalStudentId && (
                <StudentAttendanceModal
                    studentId={attendanceModalStudentId}
                    studentName={attendanceModalStudentName}
                    onClose={() => {
                        setAttendanceModalStudentId(null);
                        setAttendanceModalStudentName("");
                    }}
                />
            )}
        </main>
    );
}
