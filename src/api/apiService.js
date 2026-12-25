import axios from "axios";

const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }

  if (window.location.protocol === "capacitor:") {
    return "https://exam.smarteducationbd.com/api";
  }

  return "/api";
};

// কাস্টম axios ইনস্ট্যান্স তৈরি
const api = axios.create({
  baseURL: getApiBaseUrl(),
});

/**
 * 🛡️ Request Interceptor
 * প্রতিটি রিকোয়েস্টের সাথে অটোমেটিক Bearer Token যুক্ত করে।
 */
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/**
 * 🔐 ROLE & USER HELPERS
 */
export const getUserRole = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user"));
    return user?.role || "guest";
  } catch (e) {
    return "guest";
  }
};

export const getAuthUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch (e) {
    return null;
  }
};

// --- ১. অথেন্টিকেশন API ---
export const apiLogin = (credentials) => api.post("/auth/login", credentials);
export const apiLogout = () => api.post("/auth/logout");

// --- ২. ড্যাশবোর্ড API ---
export const getDashboardSummary = (year) =>
  api.get("/dashboard/summary", { params: { year } });
export const getTopResponsibleTeachers = (year) =>
  api.get("/dashboard/top-teachers", { params: { year } });
export const getRecentGrantedLeaves = (year) =>
  api.get("/dashboard/recent-granted-leaves", { params: { year } });
export const getAssignmentByDutyType = (year) =>
  api.get("/dashboard/assignment-by-type", { params: { year } });
export const getAssignmentByBranch = (year) =>
  api.get("/dashboard/assignment-by-branch", { params: { year } });

// --- ৩. লিভ ম্যানেজমেন্ট API ---
export const grantLeaveRequest = (payload) => api.post("/leaves", payload);
export const getGrantedLeavesByTeacher = (teacherId, year) =>
  api.get(`/leaves`, {
    params: { teacher: teacherId, status: "Granted", year },
  });

export const getAllGrantedLeavesForReport = (filters) =>
  api.get("/leaves", { params: { ...filters, status: "Granted" } });
export const deleteLeave = (leaveId) => api.delete(`/leaves/${leaveId}`);
export const updateLeave = (leaveId, payload) =>
  api.put(`/leaves/${leaveId}`, payload);
export const checkLeaveConflict = (filters) =>
  api.get("/leaves/conflict-check", { params: filters });

// --- ৪. শিক্ষক ম্যানেজমেন্ট API ---
export const getTeachers = (
  searchQuery,
  page = 1,
  limit = 20,
  campusId = "",
  includeDetails = false
) =>
  api.get("/teachers", {
    params: {
      search: searchQuery,
      page,
      limit,
      campus: campusId,
      includeDetails,
    },
  });

export const getTeacherProfile = (teacherId) =>
  api.get(`/teachers/${teacherId}`);
export const addTeacher = (teacherData) => api.post("/teachers", teacherData);
export const updateTeacher = (teacherId, updateData) =>
  api.put(`/teachers/${teacherId}`, updateData);
export const deleteTeacher = (id) => api.delete(`/teachers/${id}`);

/**
 * ✅ পারফরম্যান্স রিপোর্ট অপারেশনস
 */
export const deletePerformanceReport = (teacherId, reportId) => {
  return api.delete(`/teachers/${teacherId}/reports/${reportId}`);
};

export const addAnnualReport = (teacherId, data) =>
  api.post(`/teachers/${teacherId}/report`, data);

export const addClassPerformanceObservation = (teacherId, data) =>
  api.post(`/class-performance/teachers/${teacherId}`, data);

export const getTeacherPerformanceObservations = (
  teacherId,
  params = {}
) => api.get(`/class-performance/teachers/${teacherId}`, { params });

export const getTeacherPerformanceSummary = (teacherId) =>
  api.get(`/class-performance/teachers/${teacherId}/summary`);

export const getShiftPerformanceReport = (params = {}) =>
  api.get("/class-performance/reports/shift", { params });

export const exportShiftPerformanceReportPDF = async (params = {}) => {
  const response = await api.get("/class-performance/reports/shift/pdf", {
    params,
    responseType: "blob",
  });
  return openPdfResponse(response, "class-performance-report.pdf");
};

export const uploadBulkTeachers = (formData) =>
  api.post("/teachers/bulk-upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

// --- ৫. রুটিন API ---
export const addRoutine = (routineData) => api.post("/routines", routineData);
export const updateRoutine = (routineId, routineData) =>
  api.put(`/routines/${routineId}`, routineData);
export const deleteRoutine = (routineId) =>
  api.delete(`/routines/${routineId}`);
export const deleteRoutinesByYear = (year, password, confirmYear) =>
  api.delete(`/routines/year/${year}`, { data: { password, confirmYear } });
export const getEligibleTeachers = (filters) =>
  api.get("/routines/filter", { params: filters });
export const getTeacherRoutines = (teacherId, year) =>
  api.get(`/routines/teacher/${teacherId}`, { params: { year } });
export const uploadRoutineExcel = (formData, config = {}) =>
  api.post("/routines/bulk-upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    ...config,
  });

// --- ৬. দায়িত্ব অ্যাসাইনমেন্ট API ---
/**
 * POST /assignments
 * এখানে ইনচার্জ এক্সেস করার সময় ব্যাকএন্ড চেক করবে (Class 1-3 Restriction)
 */
export const assignDuty = (assignmentData) =>
  api.post("/assignments", assignmentData);
export const deleteAssignmentPermanently = (assignmentId) =>
  api.delete(`/assignments/${assignmentId}`);
export const getAssignmentsByTeacherAndYear = (teacherId, year) =>
  api.get(`/assignments/teacher/${teacherId}`, { params: { year } });

// --- ৭. মাস্টার ডেটা ম্যানেজমেন্ট ---
export const getBranches = () => api.get("/branches");
export const getClasses = () => api.get("/classes");
export const getSubjects = () => api.get("/subjects");
export const getResponsibilityTypes = () => api.get("/responsibility-types");

const getMasterUrl = (type, id = "") => {
  const routes = {
    branch: "/branches",
    class: "/classes",
    subject: "/subjects",
    responsibility: "/responsibility-types",
  };
  const base = routes[type];
  if (!base) throw new Error("Invalid master data type");
  return id ? `${base}/${id}` : base;
};

export const getMasterDataList = (type) => api.get(getMasterUrl(type));
export const addMasterData = (type, data) => api.post(getMasterUrl(type), data);
export const updateMasterData = (type, id, data) =>
  api.put(getMasterUrl(type, id), data);
export const deleteMasterData = (type, id) =>
  api.delete(getMasterUrl(type, id));

// --- ৮. রিপোর্ট ও ইউজার ম্যানেজমেন্ট ---
export const getReportData = (filters) =>
  api.get("/reports/data", { params: filters });

export const getExaminerExchangeDates = (filters) =>
  api.get("/reports/examiner-exchange-dates", { params: filters });

export const saveExaminerExchangeDates = (payload) =>
  api.put("/reports/examiner-exchange-dates", payload);

export const getExaminerPairOrders = (filters) =>
  api.get("/reports/examiner-pair-orders", { params: filters });

export const saveExaminerPairOrders = (payload) =>
  api.put("/reports/examiner-pair-orders", payload);

/**
 * 📄 PDF এক্সপোর্ট ফিক্স
 * সরাসরি window.open না করে বেস URL এর সাথে কনক্যাট করা হয়েছে
 */
const openPdfResponse = (response, filename) => {
  const blob = new Blob([response.data], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
  return filename;
};

const getBlobErrorMessage = async (error) => {
  const data = error.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      return JSON.parse(text).message || text;
    } catch {
      return null;
    }
  }
  return data?.message || null;
};

export const exportCustomReportToPDF = async (filters) => {
  const endpoint =
    filters.reportType === "YEARLY_SUMMARY"
      ? "/reports/export/yearly-pdf"
      : "/reports/export/custom-pdf";
  try {
    const response = await api.get(endpoint, {
      params: filters,
      responseType: "blob",
    });
    return openPdfResponse(response, "report.pdf");
  } catch (error) {
    error.reportMessage = await getBlobErrorMessage(error);
    throw error;
  }
};

export const exportCampusRoutinePDF = async ({ branchId, year }) => {
  const response = await api.get("/reports/export/campus-routine", {
    params: { branchId, year },
    responseType: "blob",
  });
  return openPdfResponse(response, "campus-routine.pdf");
};

export const getUsers = () => api.get("/users");
export const addUser = (data) => api.post("/users/add", data);
export const updateUser = (id, data) => api.put(`/users/update/${id}`, data);
export const deleteUser = (id) => api.delete(`/users/delete/${id}`);

// --- Increment evaluation & letters ---
export const getIncrementMeta = () => api.get("/increment/meta");
export const getIncrementSettings = (params) =>
  api.get("/increment/settings", { params });
export const updateIncrementSettings = (payload) =>
  api.put("/increment/settings", payload);
export const getIncrementCriteria = (params) =>
  api.get("/increment/criteria", { params });
export const getIncrementTeachers = (params) =>
  api.get("/increment/teachers", { params });
export const getTeacherIncrementSummary = (teacherId, params) =>
  api.get(`/increment/teachers/${teacherId}/summary`, { params });
export const getTeacherIncrementLetter = (teacherId, params) =>
  api.get(`/increment/teachers/${teacherId}/letter`, { params });
export const createIncrementEvaluation = (payload) =>
  api.post("/increment/evaluations", payload);
export const updateIncrementEvaluation = (id, payload) =>
  api.put(`/increment/evaluations/${id}`, payload);
export const deleteIncrementEvaluation = (id) =>
  api.delete(`/increment/evaluations/${id}`);
export const updateTeacherSalary = (teacherId, payload) =>
  api.put(`/increment/teachers/${teacherId}/salary`, payload);
export const upsertIncrementLetter = (payload) =>
  api.put("/increment/letters", payload);
export const getIncrementLetterBundle = (params) =>
  api.get("/increment/letters/bundle", { params });

export const getPayrollAttendance = (params) =>
  api.get("/payroll/attendance", { params });
export const savePayrollAttendance = (payload) =>
  api.put("/payroll/attendance", payload);
export const getPayrollSalaryReport = (params) =>
  api.get("/payroll/salary-report", { params });
export const getPayrollPayslip = (teacherId, params) =>
  api.get(`/payroll/payslip/${teacherId}`, { params });
export const getPayrollClBenefit = (params) =>
  api.get("/payroll/cl-benefit", { params });
export const getPayrollProvidentFund = (params) =>
  api.get("/payroll/provident-fund", { params });
export const savePayrollProvidentFund = (payload) =>
  api.put("/payroll/provident-fund", payload);

// --- App settings ---
export const getAppSettings = () => api.get("/settings");
export const updateAppSettings = (payload) => api.put("/settings", payload);

// --- Shift-wise Teacher Evaluation ---
export const getTeacherEvaluationMeta = () =>
  api.get("/teacher-evaluations/meta");
export const updateTeacherEvaluationSettings = (payload) =>
  api.put("/teacher-evaluations/settings", payload);
export const getTeachersForEvaluation = (params) =>
  api.get("/teacher-evaluations/teachers", { params });
export const getSingleTeacherEvaluation = (teacherId, params) =>
  api.get(`/teacher-evaluations/${teacherId}`, { params });
export const saveTeacherEvaluation = (payload) =>
  api.post("/teacher-evaluations", payload);
export const deleteTeacherEvaluation = (id) =>
  api.delete(`/teacher-evaluations/${id}`);

export default api;
